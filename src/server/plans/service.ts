import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {defaultPlanTitle,possessive,validateChild,validatePlanTitle,type ChildColour,type PlanKind} from '@/features/plans/children';
import {withContentActor} from '../db/content-context';
import {assignmentsFor,pathUpdateFor,type Assignment,type EntryState,type Update} from './progress';

// Spec 17. Child rows are readable only by their parent account (RLS, migration 0022).
// Never log or count anything from these records.
export type Child={id:string;nickname:string;age:number;colour:ChildColour;activePlanId:string|null;entries:number};
export type {EntryState} from './progress';
// Specs 18–19: each entry carries its assignments, progress and any newer path version.
export type PlanEntry={id:string;position:number;kind:PlanKind;identityId:string;revisionId:string;title:string;state:EntryState;ageMin:number|null;ageMax:number|null;minutes:number;own:boolean;assignments:Assignment[];update:Update|null;done:number;total:number};
export type ChildPlan={child:Child;plans:{id:string;title:string;active:boolean;entries:number}[];plan:{id:string;title:string;active:boolean};entries:PlanEntry[]};
export type Membership={id:string;nickname:string;colour:ChildColour;inPlan:boolean};

const code=(error:unknown)=>typeof error==='object'&&error?{code:'code' in error?error.code:'',message:'message' in error?String(error.message):''}:{code:'',message:''};
async function friendly<T>(run:()=>Promise<T>):Promise<T>{try{return await run();}catch(error){const {code:c,message}=code(error);
  if(message.includes('rootnest:child-limit'))throw new ContentError('You can add up to 8 children.',409);
  if(message.includes('rootnest:plan-limit'))throw new ContentError('A child can have up to 10 plans.',409);
  if(message.includes('rootnest:entry-limit'))throw new ContentError('A plan can hold up to 100 lessons and paths.',409);
  if(message.includes('rootnest:unavailable'))throw new ContentError('This is no longer available to add to a plan.',409);
  if(c==='23505')throw new ContentError('This is already in that plan.',409);
  throw error;}}
async function children(client:PoolClient):Promise<Child[]>{return (await client.query(`SELECT k.id,k.nickname,k.age,k.colour,c.id AS plan_id,(SELECT count(*)::int FROM curriculum_entry e WHERE e.curriculum_id=c.id) AS entries
  FROM child_profile k LEFT JOIN curriculum c ON c.child_id=k.id AND c.active ORDER BY k.created_at,k.id`)).rows.map(row=>({id:row.id,nickname:row.nickname,age:row.age,colour:row.colour,activePlanId:row.plan_id,entries:row.entries}));}
async function ownChild(client:PoolClient,id:string){const row=(await children(client)).find(child=>child.id===id);if(!row)throw new ContentError('This child could not be found.',404);return row;}
async function ownPlan(client:PoolClient,id:string){const row=(await client.query('SELECT id,child_id,title,active FROM curriculum WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw new ContentError('This plan could not be found.',404);return row;}
async function renumber(client:PoolClient,planId:string,ids:string[]){for(const [index,id] of ids.entries())await client.query('UPDATE curriculum_entry SET position=$3 WHERE id=$1 AND curriculum_id=$2 AND position<>$3',[id,planId,index+1]);}
async function entryIds(client:PoolClient,planId:string){return (await client.query('SELECT id FROM curriculum_entry WHERE curriculum_id=$1 ORDER BY position',[planId])).rows.map(row=>row.id as string);}

export async function listChildren(pool:Pool,actor:string){return withContentActor(pool,actor,children);}
export async function createChild(pool:Pool,actor:string,input:unknown){const child=validateChild(input);return friendly(()=>withContentActor(pool,actor,async client=>{
  const id=(await client.query('INSERT INTO child_profile(parent_id,nickname,age,colour) VALUES($1,$2,$3,$4) RETURNING id',[actor,child.nickname,child.age,child.colour])).rows[0].id as string;
  await client.query('INSERT INTO curriculum(child_id,title,active) VALUES($1,$2,true)',[id,defaultPlanTitle(child.nickname)]);return {id};
}));}
export async function updateChild(pool:Pool,actor:string,id:string,input:unknown){const child=validateChild(input);return withContentActor(pool,actor,async client=>{
  const row=(await client.query('UPDATE child_profile SET nickname=$2,age=$3,colour=$4 WHERE id=$1 RETURNING id',[id,child.nickname,child.age,child.colour])).rows[0];if(!row)throw new ContentError('This child could not be found.',404);return {id};
});}
// Deletes the child's plans and entries too (ON DELETE CASCADE).
export async function deleteChild(pool:Pool,actor:string,id:string){return withContentActor(pool,actor,async client=>{if(!(await client.query('DELETE FROM child_profile WHERE id=$1',[id])).rowCount)throw new ContentError('This child could not be found.',404);return {deleted:true};});}

export async function childPlan(pool:Pool,actor:string,childId:string,planId?:string|null):Promise<ChildPlan|null>{return withContentActor(pool,actor,async client=>{
  const child=(await children(client)).find(row=>row.id===childId);if(!child)return null;
  const plans=(await client.query('SELECT c.id,c.title,c.active,(SELECT count(*)::int FROM curriculum_entry e WHERE e.curriculum_id=c.id) AS entries FROM curriculum c WHERE c.child_id=$1 ORDER BY c.active DESC,c.created_at DESC',[childId])).rows;
  const plan=plans.find(row=>row.id===(planId??child.activePlanId))??plans[0];if(!plan)return null;
  const assignments=await assignmentsFor(client,plan.id);
  const lessons=(await client.query(`SELECT e.id,e.position,e.lesson_id,e.lesson_revision_id,e.title AS saved_title,r.title,r.age_min,r.age_max,r.minutes,r.visibility FROM curriculum_entry e
    LEFT JOIN lesson_revision r ON r.id=e.lesson_revision_id AND r.status='approved' WHERE e.curriculum_id=$1 AND e.lesson_id IS NOT NULL`,[plan.id])).rows;
  const paths=(await client.query(`SELECT e.id,e.position,e.path_id,e.path_revision_id,e.title AS saved_title,r.title,r.age_min,r.age_max,r.status,r.visibility,p.kind,p.owner_id=$2 AND p.removed_at IS NULL AS own FROM curriculum_entry e
    LEFT JOIN path_revision r ON r.id=e.path_revision_id AND r.status IN ('approved','draft') LEFT JOIN learning_path p ON p.id=r.path_id WHERE e.curriculum_id=$1 AND e.path_id IS NOT NULL`,[plan.id,actor])).rows;
  const of=(entry:string)=>assignments.filter(item=>item.entryId===entry),progress=(items:Assignment[])=>({done:items.filter(item=>item.done&&!item.retired).length,total:items.filter(item=>!item.retired).length});
  const entries:PlanEntry[]=lessons.map(row=>({id:row.id,position:row.position,kind:'lesson' as const,identityId:row.lesson_id,revisionId:row.lesson_revision_id,title:row.title??row.saved_title,
    state:(!row.title?'unavailable':row.visibility==='public'?'available':'retired') as EntryState,ageMin:row.age_min,ageMax:row.age_max,minutes:row.minutes??0,own:false,assignments:of(row.id),update:null,...progress(of(row.id))}));
  for(const row of paths){const items=of(row.id);
    entries.push({id:row.id,position:row.position,kind:'path',identityId:row.path_id,revisionId:row.path_revision_id,title:row.title??row.saved_title,own:row.kind==='parent'&&row.own===true,
      state:!row.title?'unavailable':row.own||row.visibility==='public'?'available':row.status==='approved'?'retired':'unavailable',ageMin:row.age_min,ageMax:row.age_max,
      minutes:items.filter(item=>!item.retired).reduce((sum,item)=>sum+item.minutes,0),assignments:items,update:await pathUpdateFor(client,actor,row.path_id,row.path_revision_id),...progress(items)});
  }
  return {child,plans,plan:{id:plan.id,title:plan.title,active:plan.active},entries:entries.sort((a,b)=>a.position-b.position)};
});}
export async function membership(pool:Pool,actor:string,kind:PlanKind,identityId:string):Promise<Membership[]>{return withContentActor(pool,actor,async client=>{
  const column=kind==='lesson'?'lesson_id':'path_id',inside=new Set((await client.query(`SELECT c.child_id FROM curriculum_entry e JOIN curriculum c ON c.id=e.curriculum_id WHERE c.active AND e.${column}=$1`,[identityId])).rows.map(row=>row.child_id));
  return (await children(client)).map(child=>({id:child.id,nickname:child.nickname,colour:child.colour,inPlan:inside.has(child.id)}));
});}
// Adds at the end of the child's active plan, or at a position (used by Undo).
export async function addToPlan(pool:Pool,actor:string,input:{kind:PlanKind;revisionId:string;childId?:string;planId?:string;position?:unknown}){return friendly(()=>withContentActor(pool,actor,async client=>{
  let planId=input.planId;if(!planId){const child=await ownChild(client,input.childId??'');planId=child.activePlanId??undefined;}
  if(!planId)throw new ContentError('This child has no active plan.',404);const plan=await ownPlan(client,planId);
  const target=(await client.query(input.kind==='lesson'?'SELECT lesson_id AS identity FROM lesson_revision WHERE id=$1':'SELECT path_id AS identity FROM path_revision WHERE id=$1',[input.revisionId])).rows[0];
  if(!target)throw new ContentError('This is no longer available to add to a plan.',404);
  const ids=await entryIds(client,plan.id),position=Number.isInteger(input.position)&&Number(input.position)>=1?Math.min(Number(input.position),ids.length+1):ids.length+1;
  await client.query('UPDATE curriculum_entry SET position=position+1 WHERE curriculum_id=$1 AND position>=$2',[plan.id,position]);
  const id=(await client.query(input.kind==='lesson'?'INSERT INTO curriculum_entry(curriculum_id,position,lesson_id,lesson_revision_id) VALUES($1,$2,$3,$4) RETURNING id':'INSERT INTO curriculum_entry(curriculum_id,position,path_id,path_revision_id) VALUES($1,$2,$3,$4) RETURNING id',[plan.id,position,target.identity,input.revisionId])).rows[0].id as string;
  const nickname=(await client.query('SELECT nickname FROM child_profile WHERE id=$1',[plan.child_id])).rows[0].nickname as string;
  return {id,planId:plan.id,childId:plan.child_id as string,message:`Added to ${possessive(nickname)} plan.`};
}));}
export async function moveEntry(pool:Pool,actor:string,entryId:string,to:unknown){return withContentActor(pool,actor,async client=>{
  const entry=(await client.query('SELECT curriculum_id FROM curriculum_entry WHERE id=$1',[entryId])).rows[0];if(!entry)throw new ContentError('This plan item could not be found.',404);
  await ownPlan(client,entry.curriculum_id);const ids=(await entryIds(client,entry.curriculum_id)).filter(id=>id!==entryId);
  if(!Number.isInteger(to)||Number(to)<1||Number(to)>ids.length+1)throw new ContentError('Choose a position in this plan.');
  ids.splice(Number(to)-1,0,entryId);await renumber(client,entry.curriculum_id,ids);return {position:Number(to)};
});}
export async function removeEntry(pool:Pool,actor:string,entryId:string){return withContentActor(pool,actor,async client=>{
  const entry=(await client.query('SELECT * FROM curriculum_entry WHERE id=$1',[entryId])).rows[0];if(!entry)throw new ContentError('This plan item could not be found.',404);
  await ownPlan(client,entry.curriculum_id);await client.query('DELETE FROM curriculum_entry WHERE id=$1',[entryId]);await renumber(client,entry.curriculum_id,await entryIds(client,entry.curriculum_id));
  return {planId:entry.curriculum_id as string,kind:(entry.lesson_id?'lesson':'path') as PlanKind,revisionId:(entry.lesson_revision_id??entry.path_revision_id) as string,position:entry.position as number,title:entry.title as string};
});}
export async function createPlan(pool:Pool,actor:string,childId:string,title:unknown){const name=validatePlanTitle(title);return friendly(()=>withContentActor(pool,actor,async client=>{
  await ownChild(client,childId);await client.query('UPDATE curriculum SET active=false WHERE child_id=$1 AND active',[childId]);
  return {id:(await client.query('INSERT INTO curriculum(child_id,title,active) VALUES($1,$2,true) RETURNING id',[childId,name])).rows[0].id as string};
}));}
export async function activatePlan(pool:Pool,actor:string,planId:string){return withContentActor(pool,actor,async client=>{
  const plan=await ownPlan(client,planId);await client.query('UPDATE curriculum SET active=false WHERE child_id=$1 AND active AND id<>$2',[plan.child_id,planId]);await client.query('UPDATE curriculum SET active=true WHERE id=$1',[planId]);return {id:planId};
});}
export async function renamePlan(pool:Pool,actor:string,planId:string,title:unknown){const name=validatePlanTitle(title);return withContentActor(pool,actor,async client=>{await ownPlan(client,planId);await client.query('UPDATE curriculum SET title=$2 WHERE id=$1',[planId,name]);return {id:planId};});}
