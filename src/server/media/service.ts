import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {normaliseImage} from './image';
import type {ObjectStore} from './store';
import {log} from '../observability/log';
type Upload={contentType:string;name:string;origin:string;rights:string;licence:string};
function validateMetadata(value:Upload){
  if(!['human','ai','licensed'].includes(value.origin)) throw new ContentError('Choose how this image was created.');
  for(const [key,max] of [['rights',1000],['licence',200]] as const) if(typeof value[key]!=='string'||!value[key].trim()||value[key].length>max||/[\x00-\x1f]/.test(value[key])) throw new ContentError(`Add a ${key==='rights'?'source and rights statement':'licence'} (up to ${max} characters).`);
  const name=value.name.replaceAll('\\','/').split('/').at(-1)?.replace(/[^\p{L}\p{N} ._-]/gu,'').slice(0,160).trim()||'lesson-page';
  return {...value,name,rights:value.rights.trim(),licence:value.licence.trim()};
}
export async function ingestImage(pool:Pool,store:ObjectStore,actor:string,bytes:Buffer,input:Upload){
  const metadata=validateMetadata(input);
  // Any signed-in account may upload its own images (Spec 20); RLS and a per-account quota apply.
  // Check the quota before spending image-decoding or object-store resources.
  if(!(await withContentActor(pool,actor,client=>client.query("SELECT app_is_admin() OR (SELECT count(*) FROM media_asset WHERE owner_id=$1)<100 AS ok",[actor]))).rows[0].ok)throw new ContentError('You can keep up to 100 images. Delete ones you no longer use first.',409);
  const image=await normaliseImage(bytes,metadata.contentType);
  const id=randomUUID(),originalKey=`media/${id}/original.webp`,previewKey=`media/${id}/preview.webp`;
  await withContentActor(pool,actor,async client=>{await client.query('INSERT INTO media_asset(id,owner_id,original_key,preview_key,filename,origin,rights,licence) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,actor,originalKey,previewKey,metadata.name,metadata.origin,metadata.rights,metadata.licence]);});
  // Pending metadata survives a partial failure; cleanup can safely remove both keys.
  await withContentActor(pool,actor,async client=>{
    // Hold the asset lock until both bounded storage requests settle. Account
    // erasure and cleanup must queue deletion after the final write, never before.
    const pending=await client.query("SELECT id FROM media_asset WHERE id=$1 AND state='pending' FOR UPDATE",[id]);
    if(!pending.rowCount) throw new Error('Upload expired before writing');
    await store.put(originalKey,image.original,'image/webp');
    await store.put(previewKey,image.preview,'image/webp');
    const result=await client.query("UPDATE media_asset SET state='ready',byte_size=$2,width=$3,height=$4,sha256=$5 WHERE id=$1 AND state='pending' RETURNING id",[id,image.original.length,image.width,image.height,image.sha256]);
    if(!result.rowCount) throw new Error('Upload expired before completion');
  });
  return {id,name:metadata.name,width:image.width,height:image.height};
}
export async function listAssets(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{return (await client.query("SELECT id,filename,width,height,origin,rights,licence,created_at FROM media_asset WHERE state='ready' AND (app_is_admin() OR owner_id=app_actor()) ORDER BY created_at DESC LIMIT 100")).rows;});}
export async function getAuthorisedAsset(pool:Pool,actor:string|null,id:string,variant:'original'|'preview'){
  return withContentActor(pool,actor,async client=>{
    const row=(await client.query("SELECT *,app_can_review() AS editorial,asset_is_public(id) AS public FROM media_asset WHERE id=$1 AND state='ready'",[id])).rows[0];
    if(!row||(!(actor&&row.owner_id===actor)&&!row.editorial&&(variant!=='preview'||!row.public))) throw new ContentError('This image is not available.',404);
    // Public readers only ever receive the promotional, watermarked derivative.
    return {key:variant==='preview'?row.preview_key as string:row.original_key as string,mimeType:row.mime_type as string,filename:'entrello-page.webp',watermark:!(actor&&row.owner_id===actor)&&!row.editorial};
  });
}
export async function deleteAsset(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{
  const row=(await client.query('SELECT id FROM media_asset WHERE id=$1 AND (owner_id=app_actor() OR app_is_admin()) FOR UPDATE',[id])).rows[0];
  if(!row) throw new ContentError('This image could not be found.',404);
  if((await client.query('SELECT FROM revision_asset WHERE asset_id=$1 LIMIT 1',[id])).rowCount) throw new ContentError('This image is used in a lesson. Remove its draft references first; approved revisions keep their images.',409);
  if((await client.query('SELECT FROM path_revision WHERE cover_asset_id=$1 LIMIT 1',[id])).rowCount) throw new ContentError('This image is the cover of a learning path. Remove it from the path first.',409);
  if((await client.query('SELECT FROM blog_post_asset WHERE asset_id=$1 LIMIT 1',[id])).rowCount) throw new ContentError('This image is used in a blog post. Remove it from the post first.',409);
  if((await client.query('SELECT FROM legacy_archive_asset WHERE asset_id=$1 LIMIT 1',[id])).rowCount) throw new ContentError('This image is retained with earlier lesson content and cannot be deleted separately.',409);
  await client.query('DELETE FROM media_asset WHERE id=$1',[id]);
});}
export async function cleanupMedia(pool:Pool,store:ObjectStore){
  await pool.query('SELECT reclaim_abandoned_media()');
  let removed=0;
  for(let count=0;count<200;count++){
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const row=(await client.query('SELECT id,object_key FROM media_deletion WHERE available_at<=now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1')).rows[0];
      if(!row){await client.query('COMMIT');break;}
      try {await store.remove(row.object_key);await client.query('DELETE FROM media_deletion WHERE id=$1',[row.id]);removed++;}
      catch {await client.query("UPDATE media_deletion SET attempts=attempts+1,available_at=now()+least(3600,30*power(2,least(attempts,7)))*interval '1 second' WHERE id=$1",[row.id]);log.warn('media.cleanup_delayed');}
      await client.query('COMMIT');
    } catch(error){await client.query('ROLLBACK');throw error;} finally{client.release();}
  }
  return removed;
}
