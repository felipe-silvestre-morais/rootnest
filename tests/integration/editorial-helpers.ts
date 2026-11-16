import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';

// Raw-SQL tests publish through the same enforced editorial path as the service (migration 0013).
export const fullChecklist={facts:true,ageFit:true,content:true,safety:true,rights:true,print:true,guidance:true,accessibility:true,aiChecked:true,noSourcesNeeded:true};
async function note(client:PoolClient,value:object){await client.query("SELECT set_config('entrello.editorial',$1,true)",[JSON.stringify(value)]);}
export async function approveForTest(client:PoolClient,revision:string,visibility:'public'|'private'='public'){
  await note(client,{action:'submit'});
  await client.query("UPDATE lesson_revision SET status='pending' WHERE id=$1",[revision]);
  await note(client,{action:'approve',checklist:fullChecklist});
  await client.query('UPDATE lesson_revision SET status=\'approved\',visibility=$2 WHERE id=$1',[revision,visibility]);
}
export async function withdrawForTest(client:PoolClient,revision:string){
  await note(client,{action:'withdraw',category:'quality',reason:'Withdrawn by an automated test.'});
  await client.query("UPDATE lesson_revision SET status='withdrawn' WHERE id=$1",[revision]);
}
// A complete image page for raw-SQL tests: call as the migration owner, before switching to the content role.
export async function imagePageForTest(client:PoolClient,revision:string,owner:string,pageNumber=1){
  const id=randomUUID();
  await client.query("SELECT set_config('entrello.user_id',$1,true)",[owner]);
  await client.query(`INSERT INTO media_asset(id,owner_id,role,state,original_key,preview_key,filename,byte_size,width,height,sha256,origin,rights,licence)
    VALUES($1,$2,'printable_image','ready',$3,$4,'page.webp',100,100,140,repeat('a',64),'human','Created for a test','Original work')`,[id,owner,`media/${id}/original.webp`,`media/${id}/preview.webp`]);
  await client.query('INSERT INTO revision_asset(revision_id,asset_id) VALUES($1,$2)',[revision,id]);
  await client.query("INSERT INTO lesson_page(revision_id,page_number,asset_id,alt_text,content) VALUES($1,$2,$3,'A complete test page','{}')",[revision,pageNumber,id]);
  return id;
}
