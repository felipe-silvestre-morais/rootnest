import type {Pool} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
export type ResourceKind='lesson'|'path';
export type LibraryItem={kind:ResourceKind;id:string;revisionId:string;title:string;state:'available'|'retired'|'unavailable';savedAt:string;ageMin:number|null;ageMax:number|null;minutes:number;count:number;latestRevisionId:string|null};
function tables(kind:ResourceKind){if(!['lesson','path'].includes(kind))throw new ContentError('Choose a lesson or learning path.');return kind==='lesson'?{saved:'saved_lesson',revision:'lesson_revision',identity:'lesson_id'}:{saved:'saved_path',revision:'path_revision',identity:'path_id'};}
export async function saveResource(pool:Pool,actor:string,kind:ResourceKind,id:string){const t=tables(kind);return withContentActor(pool,actor,async client=>{
  const row=(await client.query(`SELECT id,${t.identity} AS identity,title FROM ${t.revision} WHERE id=$1 AND status='approved' AND visibility='public'`,[id])).rows[0];if(!row)throw new ContentError('This resource is not available to save.',404);
  await client.query(`INSERT INTO ${t.saved}(user_id,${t.identity},revision_id,title) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,${t.identity}) DO UPDATE SET revision_id=EXCLUDED.revision_id,title=EXCLUDED.title`,[actor,row.identity,id,row.title]);return {saved:true,id:row.identity as string};
});}
export async function removeResource(pool:Pool,actor:string,kind:ResourceKind,id:string){const t=tables(kind);return withContentActor(pool,actor,client=>client.query(`DELETE FROM ${t.saved} WHERE user_id=$1 AND ${t.identity}=$2`,[actor,id]));}
export async function savedState(pool:Pool,actor:string,kind:ResourceKind,id:string){const t=tables(kind);return withContentActor(pool,actor,async client=>(await client.query(`SELECT revision_id FROM ${t.saved} WHERE user_id=$1 AND ${t.identity}=$2`,[actor,id])).rows[0]?.revision_id as string|undefined);}
export async function getLibrary(pool:Pool,actor:string):Promise<LibraryItem[]>{return withContentActor(pool,actor,async client=>{
  const result:LibraryItem[]=[];
  for(const kind of ['lesson','path'] as const){const t=tables(kind);
    const rows=(await client.query(`SELECT b.${t.identity} AS identity,b.revision_id,b.title AS saved_title,b.saved_at,r.title,r.age_min,r.age_max,r.visibility,r.status,
      (SELECT n.id FROM ${t.revision} n WHERE n.${t.identity}=b.${t.identity} AND n.revision_number>saved_revision_number(b.revision_id,'${kind}') AND n.status='approved' AND n.visibility='public' ${kind==='path'?`AND NOT EXISTS(SELECT FROM path_item x JOIN lesson_revision y ON y.id=x.lesson_revision_id WHERE x.path_revision_id=n.id AND (y.status<>'approved' OR y.visibility<>'public'))`:''} ORDER BY n.revision_number DESC LIMIT 1) AS latest,
      ${kind==='lesson'?`r.minutes,(SELECT count(*)::int FROM lesson_page p WHERE p.revision_id=r.id) AS count,true AS dependencies,true AS public_dependencies`:`coalesce((SELECT sum(l.minutes)::int FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id),0) AS minutes,(SELECT count(*)::int FROM path_item i WHERE i.path_revision_id=r.id) AS count,NOT EXISTS(SELECT FROM path_item i LEFT JOIN lesson_revision l ON l.id=i.lesson_revision_id AND l.status='approved' WHERE i.path_revision_id=r.id AND l.id IS NULL) AS dependencies,NOT EXISTS(SELECT FROM path_item x LEFT JOIN lesson_revision y ON y.id=x.lesson_revision_id WHERE x.path_revision_id=r.id AND (y.id IS NULL OR y.status<>'approved' OR y.visibility<>'public')) AS public_dependencies`}
      FROM ${t.saved} b LEFT JOIN ${t.revision} r ON r.id=b.revision_id WHERE b.user_id=$1 ORDER BY b.saved_at DESC LIMIT 500`,[actor])).rows;
    for(const row of rows){const available=row.status==='approved'&&row.dependencies;result.push({kind,id:row.identity,revisionId:row.revision_id,title:row.saved_title,state:!available?'unavailable':row.visibility==='public'&&row.public_dependencies?'available':'retired',savedAt:new Date(row.saved_at).toISOString(),ageMin:available?row.age_min:null,ageMax:available?row.age_max:null,minutes:available?row.minutes:0,count:available?row.count:0,latestRevisionId:row.latest&&row.latest!==row.revision_id?row.latest:null});}
  }return result.sort((a,b)=>b.savedAt.localeCompare(a.savedAt));
});}
