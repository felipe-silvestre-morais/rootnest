import type {Pool,PoolClient} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {slugify} from '@/features/catalogue/filters';
import {shortNote,subjectName,type SuggestionStatus} from '@/features/subjects/suggestions';
import {artFor,illustrationKey,type ArtKey} from '@/features/subjects/illustrations';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';

// Subjects and parents' subject suggestions. Creating subjects and topics, and deciding
// suggestions, is for administrators only (enforced in PostgreSQL too).
export type Suggestion={id:string;name:string;note:string;status:SuggestionStatus;decisionNote:string;subjectId:string|null;subjectName:string|null;createdAt:string;decidedAt:string|null};
export type AdminSubject={id:string;name:string;description:string;icon:ArtKey;published:number;topics:{id:string;title:string;slug:string;lessons:number}[]};

function suggestion(row:Record<string,unknown>):Suggestion{return {id:row.id as string,name:row.name as string,note:row.note as string,status:row.status as SuggestionStatus,decisionNote:row.decision_note as string,
  subjectId:(row.subject_id as string)??null,subjectName:(row.subject_name as string)??null,createdAt:new Date(row.created_at as string).toISOString(),decidedAt:row.decided_at?new Date(row.decided_at as string).toISOString():null};}
const suggestionColumns='g.id,g.name,g.note,g.status,g.decision_note,g.subject_id,s.name AS subject_name,g.created_at,g.decided_at';
const existing=async(client:PoolClient,name:string)=>(await client.query('SELECT id,name FROM subject WHERE lower(name)=lower($1)',[name])).rows[0] as {id:string;name:string}|undefined;

export async function suggestSubject(pool:Pool,actor:string,input:{name?:unknown;note?:unknown}){
  const name=subjectName(input.name),note=shortNote(input.note);
  try{return await withContentActor(pool,actor,async client=>{
    const found=await existing(client,name);if(found)throw new ContentError(`Entrello already has ${found.name}. Choose it in Explore.`,409);
    const id=(await client.query('INSERT INTO subject_suggestion(user_id,name,note) VALUES($1,$2,$3) RETURNING id',[actor,name,note])).rows[0].id as string;
    return {id,name};
  });}catch(error){
    if(error instanceof ContentError)throw error;
    const message=typeof error==='object'&&error&&'message' in error?String(error.message):'',code=typeof error==='object'&&error&&'code' in error?error.code:'';
    if(message.includes('entrello:suggestion-text'))throw new ContentError('Please leave out links, contact details and unkind words.');
    if(message.includes('entrello:suggestion-limit'))throw new ContentError('You have 10 suggestions waiting. Please wait for a decision before suggesting more.',409);
    if(code==='23505')throw new ContentError('You already suggested that subject. It is waiting for a decision.',409);
    throw error;
  }
}
export async function mySuggestions(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>(await client.query(`SELECT ${suggestionColumns} FROM subject_suggestion g LEFT JOIN subject s ON s.id=g.subject_id WHERE g.user_id=$1 ORDER BY g.created_at DESC LIMIT 50`,[actor])).rows.map(suggestion));}

export async function adminSubjects(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);
  const rows=(await client.query(`SELECT s.id,s.name,s.description,s.icon,t.id AS topic_id,t.title,t.slug,
      (SELECT count(DISTINCT l.id)::int FROM lesson l JOIN lesson_revision r ON r.lesson_id=l.id AND r.status='approved' AND r.visibility='public' WHERE l.primary_topic_id=t.id) AS lessons
    FROM subject s LEFT JOIN topic t ON t.subject_id=s.id ORDER BY s.name,t.title`)).rows;
  const subjects=new Map<string,AdminSubject>();
  for(const row of rows){const subject:AdminSubject=subjects.get(row.id)??{id:row.id,name:row.name,description:row.description,icon:artFor(row.name,row.icon),published:0,topics:[]};subjects.set(row.id,subject);
    if(row.topic_id){subject.topics.push({id:row.topic_id,title:row.title,slug:row.slug,lessons:row.lessons});subject.published+=row.lessons;}}
  const suggestions=(await client.query(`SELECT ${suggestionColumns} FROM subject_suggestion g LEFT JOIN subject s ON s.id=g.subject_id ORDER BY g.status='open' DESC,CASE WHEN g.status='open' THEN g.created_at END,g.decided_at DESC NULLS LAST LIMIT 100`)).rows.map(suggestion);
  return {subjects:[...subjects.values()],suggestions};
});}
async function uniqueSubjectId(client:PoolClient,name:string){const base=slugify(name).slice(0,50)||'subject';for(let n=1;n<50;n++){const id=n===1?base:`${base}-${n}`;if(!(await client.query('SELECT 1 FROM subject WHERE id=$1',[id])).rowCount)return id;}throw new ContentError('Choose a different subject name.',409);}
async function insertTopic(client:PoolClient,subjectId:string,title:string){
  const slug=slugify(title).slice(0,60)||'topic';
  if((await client.query('SELECT 1 FROM topic WHERE subject_id=$1 AND (slug=$2 OR lower(title)=lower($3))',[subjectId,slug,title])).rowCount)throw new ContentError('This subject already has that topic.',409);
  return (await client.query('INSERT INTO topic(subject_id,slug,title) VALUES($1,$2,$3) RETURNING id',[subjectId,slug,title])).rows[0].id as string;
}
// A topic typed while creating a lesson: reuses a matching topic instead of refusing it.
export async function ensureTopic(client:PoolClient,subjectId:string,title:unknown){
  const name=subjectName(title,'topic name');await client.query("SELECT pg_advisory_xact_lock(hashtext('entrello:subjects'))");
  if(!(await client.query('SELECT 1 FROM subject WHERE id=$1',[subjectId])).rowCount)throw new ContentError('This subject could not be found.',404);
  const found=(await client.query('SELECT id FROM topic WHERE subject_id=$1 AND (slug=$2 OR lower(title)=lower($3))',[subjectId,slugify(name).slice(0,60)||'topic',name])).rows[0];
  return (found?.id as string|undefined)??insertTopic(client,subjectId,name);
}
// Creates a subject with its first topic (lessons need a topic). From a suggestion, it
// also marks every open suggestion of the same name as added.
const icon=(value:unknown,name:string)=>{if(value===undefined||value===null||value==='')return artFor(name);try{return illustrationKey(value);}catch{throw new ContentError('Choose an illustration from the library.');}};
export async function createSubject(pool:Pool,actor:string,input:{name?:unknown;description?:unknown;topic?:unknown;suggestionId?:unknown;icon?:unknown}){
  const name=subjectName(input.name),description=shortNote(input.description,300),topic=subjectName(input.topic,'first topic'),art=icon(input.icon,name),suggestionId=typeof input.suggestionId==='string'?input.suggestionId:null;
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);await client.query("SELECT pg_advisory_xact_lock(hashtext('entrello:subjects'))");
    let subject=await existing(client,name),created=false;
    if(subject&&!suggestionId)throw new ContentError(`${subject.name} already exists.`,409);
    if(!subject){const id=await uniqueSubjectId(client,name);await client.query('INSERT INTO subject(id,name,description,icon) VALUES($1,$2,$3,$4)',[id,name,description,art]);await insertTopic(client,id,topic);subject={id,name};created=true;}
    if(suggestionId&&!(await client.query("SELECT 1 FROM subject_suggestion WHERE id=$1 AND status='open'",[suggestionId])).rowCount)throw new ContentError('That suggestion was already decided. Reload to see it.',409);
    await client.query("UPDATE subject_suggestion SET status='added',subject_id=$2 WHERE status='open' AND (id=$1 OR lower(name)=lower($3))",[suggestionId,subject.id,name]);
    return {subjectId:subject.id,name:subject.name,created};
  });
}
export async function addTopic(pool:Pool,actor:string,subjectId:string,title:unknown){const name=subjectName(title,'topic name');return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);if(!(await client.query('SELECT 1 FROM subject WHERE id=$1',[subjectId])).rowCount)throw new ContentError('This subject could not be found.',404);
  return {topicId:await insertTopic(client,subjectId,name)};
});}
export async function declineSuggestion(pool:Pool,actor:string,id:string,note:unknown){const text=shortNote(note);return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);
  if(!(await client.query("UPDATE subject_suggestion SET status='declined',decision_note=$2 WHERE id=$1 AND status='open'",[id,text])).rowCount)throw new ContentError('That suggestion was already decided. Reload to see it.',409);
  return {declined:true};
});}
// Choose a subject's illustration from the library (src/features/subjects/illustrations.ts).
export async function setSubjectIcon(pool:Pool,actor:string,subjectId:string,value:unknown){return withContentActor(pool,actor,async client=>{
  await assertAdmin(client);const subject=(await client.query('SELECT name FROM subject WHERE id=$1',[subjectId])).rows[0];if(!subject)throw new ContentError('This subject could not be found.',404);
  const art=icon(value,subject.name);await client.query('UPDATE subject SET icon=$2 WHERE id=$1',[subjectId,art]);return {icon:art};
});}
export async function adminSubject(pool:Pool,actor:string,subjectId:string){const {subjects,suggestions}=await adminSubjects(pool,actor);
  const subject=subjects.find(item=>item.id===subjectId);return subject?{subject,suggestions:suggestions.filter(item=>item.subjectId===subjectId)}:null;}
// Renames a subject or changes its description; its id (used in links) never changes.
export async function updateSubject(pool:Pool,actor:string,subjectId:string,input:{name?:unknown;description?:unknown}){
  const name=subjectName(input.name),description=shortNote(input.description,300);
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);await client.query("SELECT pg_advisory_xact_lock(hashtext('entrello:subjects'))");
    const clash=await existing(client,name);if(clash&&clash.id!==subjectId)throw new ContentError(`${clash.name} already exists.`,409);
    if(!(await client.query('UPDATE subject SET name=$2,description=$3 WHERE id=$1',[subjectId,name,description])).rowCount)throw new ContentError('This subject could not be found.',404);
    return {subjectId,name};
  });
}
