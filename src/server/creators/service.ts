import type {Pool} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {slugify} from '@/features/catalogue/filters';
import {withContentActor} from '../db/content-context';
import {pathViews,type PathView} from '../paths/service';

// Spec 20: optional public creator names. Public only when the parent turns it on;
// moderators can hide one (migration 0029).
export type Creator={name:string;slug:string;public:boolean;hidden:string|null};
export type CreatorLesson={lessonId:string;revisionId:string;title:string;subject:string;ageMin:number;ageMax:number;minutes:number};

export function validateCreatorName(value:unknown){
  const name=typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
  if(name.length<2||name.length>40||!/^[\p{L}\p{N}][\p{L}\p{N} .'’-]*$/u.test(name))throw new ContentError('Use 2–40 letters, numbers, spaces, hyphens or apostrophes.');
  return {name,slug:slugify(name)};
}
function friendly(error:unknown):never{
  const message=typeof error==='object'&&error&&'message' in error?String(error.message):'',code=typeof error==='object'&&error&&'code' in error?error.code:'';
  if(message.includes('entrello:creator-name'))throw new ContentError('Choose a different name: links, contact details, unkind words and names like “Entrello” or “Moderator” are not allowed.');
  if(code==='23505')throw new ContentError('Another parent already uses that name. Try a different one.',409);
  throw error;
}
export async function myCreator(pool:Pool,actor:string):Promise<Creator|null>{return withContentActor(pool,actor,async client=>{
  const row=(await client.query('SELECT name,slug,public,hidden_at,hidden_reason FROM creator_profile WHERE user_id=$1',[actor])).rows[0];
  return row?{name:row.name,slug:row.slug,public:row.public,hidden:row.hidden_at?row.hidden_reason||'A moderator hid this name.':null}:null;
});}
export async function saveCreator(pool:Pool,actor:string,input:{name?:unknown;public?:unknown}){
  const {name,slug}=validateCreatorName(input.name),visible=input.public===true;
  try{return await withContentActor(pool,actor,async client=>{
    const current=(await client.query('SELECT name,hidden_at FROM creator_profile WHERE user_id=$1 FOR UPDATE',[actor])).rows[0];
    if(!current){await client.query('INSERT INTO creator_profile(user_id,name,slug,public) VALUES($1,$2,$3,$4)',[actor,name,slug,visible]);return {name,slug,public:visible};}
    if(current.hidden_at&&current.name===name)throw new ContentError('A moderator hid this name. Choose a new name to show it again.',409);
    // A new name after a moderator hid the old one starts fresh.
    await client.query(`UPDATE creator_profile SET name=$2,slug=$3,public=$4${current.hidden_at?",hidden_at=NULL,hidden_reason=''":''} WHERE user_id=$1`,[actor,name,slug,visible]);
    return {name,slug,public:visible};
  });}catch(error){if(error instanceof ContentError)throw error;return friendly(error);}
}
export async function deleteCreator(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{await client.query('DELETE FROM creator_profile WHERE user_id=$1',[actor]);return {deleted:true};});}
export async function hideCreator(pool:Pool,actor:string,slug:string,reason:unknown){
  const note=typeof reason==='string'?reason.trim():'';if(note.length<5||note.length>1000)throw new ContentError('Add a short reason (5–1,000 characters). The parent will see it.');
  return withContentActor(pool,actor,async client=>{
    const row=(await client.query('SELECT user_id FROM creator_profile WHERE slug=$1',[slug])).rows[0];if(!row)throw new ContentError('This creator could not be found.',404);
    await client.query('SELECT hide_creator($1,$2)',[row.user_id,note]);return {hidden:true};
  });
}
// A creator page: only public, unhidden names, with their published lessons and shared paths.
export async function creatorPage(pool:Pool,slug:string){
  const data=await withContentActor(pool,null,async client=>{
    const profile=(await client.query('SELECT user_id,name,slug,created_at FROM creator_profile WHERE slug=$1 AND public AND hidden_at IS NULL',[slug])).rows[0];if(!profile)return null;
    const lessons:CreatorLesson[]=(await client.query(`SELECT DISTINCT ON (l.id) l.id AS "lessonId",r.id AS "revisionId",r.title,s.name AS subject,r.age_min AS "ageMin",r.age_max AS "ageMax",r.minutes
      FROM lesson l JOIN lesson_revision r ON r.lesson_id=l.id AND r.status='approved' AND r.visibility='public' JOIN topic t ON t.id=l.primary_topic_id JOIN subject s ON s.id=t.subject_id
      WHERE l.owner_id=$1 AND l.contributed ORDER BY l.id,r.revision_number DESC`,[profile.user_id])).rows;
    // Each shared path's current public version, read together (one query per path was one transaction per path).
    const revisionIds=(await client.query("SELECT DISTINCT ON(r.path_id) r.id FROM learning_path p JOIN path_revision r ON r.path_id=p.id AND r.status='approved' AND r.visibility='public' WHERE p.owner_id=$1 AND p.kind='parent' ORDER BY r.path_id,r.revision_number DESC",[profile.user_id])).rows.map(row=>row.id as string);
    const paths:PathView[]=await pathViews(client,revisionIds);
    return {name:profile.name as string,slug:profile.slug as string,since:new Date(profile.created_at).toISOString(),lessons:lessons.sort((a,b)=>a.title.localeCompare(b.title,'en-GB')),paths};
  });
  return data;
}
