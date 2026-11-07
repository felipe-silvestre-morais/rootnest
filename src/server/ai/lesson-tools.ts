import type {Pool,PoolClient} from 'pg';
import type {AiConfig} from '@/config/ai';
import {ContentError} from '@/features/authoring/document';
import {activityStyles,fillPrompt,noDetails,validateDetailsRefreshInput,validatePageEditInput,type DetailsRefreshInput,type PageEditInput} from '@/features/ai/input';
import {withContentActor} from '../db/content-context';
import {assertAdmin,getLesson} from '../authoring/service';
import {consumeLimit} from '../auth/rate-limit';
import {estimateEdit,estimateText} from './pricing';
import {PROMPT_VERSION,detailsSystem,editBrief} from './prompts';
import {chosenConfig,currentPrompts,requestModels} from './service';
import type {Checkpoint} from './pipeline';
import type {Details} from './details';

// Lesson Studio's AI tools for a draft: redraw one page from a change request, or rewrite the lesson details from the
// current pages. Each is a queued request like the others; the admin then uses the result or sets it aside.
export type LessonTool={id:string;kind:'page_edit'|'details_refresh';status:string;outcome:string;createdAt:string;page:number|null;change:string;source:string|null;
  candidate:{id:string;filename:string;width:number;height:number;origin:string;rights:string;licence:string}|null;details:(Omit<Details['lesson'],'topicId'|'ageMin'|'ageMax'|'difficulty'|'activityType'>&{alts:string[];notes:string[]})|null};

// Worst-case reservations, shown before an admin starts one. The fake provider costs nothing.
export function lessonToolCosts(config:AiConfig){
  if(config.provider==='fake') return {redraw:0,details:0};
  const image=config.prices[config.models.image],text=config.prices[config.models.text];
  const redraw=image?estimateEdit(image,'x'.repeat(2500),config.imageQuality):0;
  return {redraw:Math.round(redraw*100)/100,details:text?Math.round(estimateText(text,detailsSystem()+'x'.repeat(3000),8000,3600)*100)/100:0};
}

// A draft the admin can still edit, with the page images the request may start from: the saved pages, or images the
// admin made or uploaded (such as an earlier redraw not saved yet).
async function draftFor(pool:Pool,actor:string,config:AiConfig,revisionId:string){
  if(config.problem) throw new ContentError(config.problem,503);
  if(!config.enabled) throw new ContentError('The AI pilot is switched off. Set AI_PILOT_ENABLED=true to use it.',503);
  const lesson=await getLesson(pool,actor,revisionId);
  if(lesson.status!=='draft'||lesson.frozen) throw new ContentError('Only a draft lesson can be changed with AI.',409);
  return lesson;
}
async function usableImages(client:PoolClient,actor:string,ids:string[],saved:string[]){
  const rows=(await client.query("SELECT id,width,height FROM media_asset WHERE id=ANY($1::uuid[]) AND state='ready' AND (owner_id=$2 OR id=ANY($3::uuid[]))",[ids,actor,saved])).rows as {id:string;width:number;height:number}[];
  if(rows.length!==new Set(ids).size) throw new ContentError('One of the page images could not be found. Upload it again.');
  return ids.map(id=>rows.find(row=>row.id===id)!);
}
// One at a time per page (or for the details): a new request sets aside an earlier result that was not used.
async function queue(client:PoolClient,actor:string,config:AiConfig,kind:'page_edit'|'details_refresh',input:PageEditInput|DetailsRefreshInput){
  await assertAdmin(client);
  if((await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new ContentError('The AI pilot is paused. Resume it on the AI pilot page first.',409);
  // Each request keeps the prompts it used, as new lessons do.
  const prompts=await currentPrompts(client);
  input.safetyRules=prompts.safety;
  if(input.kind==='page_edit'){input.brief=editBrief(input,prompts.edit);input.rules={page:prompts.pageRules};}
  else input.rules={writing:prompts.writing,narration:prompts.narration};
  const same="kind=$1 AND input->>'revisionId'=$2 AND coalesce(input->>'page','')=$3 AND resolution IS NULL",page=input.kind==='page_edit'?String(input.page):'';
  if((await client.query(`SELECT FROM generation_request WHERE ${same} AND status IN ('queued','running')`,[kind,input.revisionId,page])).rowCount) throw new ContentError(input.kind==='page_edit'?`Page ${input.page} is already being redrawn.`:'The lesson details are already being refreshed.',409);
  await client.query(`UPDATE generation_request SET resolution='dismissed' WHERE ${same}`,[kind,input.revisionId,page]);
  return (await client.query('INSERT INTO generation_request(owner_id,input,provider,prompt_version,kind,text_model,image_model,image_quality) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[actor,JSON.stringify(input),config.provider,PROMPT_VERSION,kind,...requestModels(kind,await chosenConfig(client,config))])).rows[0] as {id:string};
}

export async function createPageEdit(pool:Pool,actor:string,config:AiConfig,revisionId:string,page:number,body:unknown){
  const {assetId,change}=validatePageEditInput(body);
  if(page!==1&&page!==2) throw new ContentError('Choose page 1 or 2.');
  const lesson=await draftFor(pool,actor,config,revisionId),doc=lesson.document;
  if(!doc.topicId) throw new ContentError('Choose a topic and save the lesson first.');
  return withContentActor(pool,actor,async client=>{
    const [image]=await usableImages(client,actor,[assetId],doc.pages.map(item=>item.assetId).filter(Boolean));
    const limit=await consumeLimit(pool,`ai-page:${actor}`,20,3600);
    if(!limit.allowed) throw new ContentError('Too many pages were redrawn in the last hour. Please try again later.',429);
    return queue(client,actor,config,'page_edit',{kind:'page_edit',revisionId,page,assetId,goal:change,notes:'',topicId:doc.topicId,ageMin:doc.ageMin,ageMax:doc.ageMax,paperSize:'A4',orientation:image.width>image.height?'landscape':'portrait'});
  });
}

export async function createDetailsRefresh(pool:Pool,actor:string,config:AiConfig,revisionId:string,body:unknown){
  const {assetIds,notes}=validateDetailsRefreshInput(body);
  const lesson=await draftFor(pool,actor,config,revisionId),doc=lesson.document;
  if(!doc.topicId) throw new ContentError('Choose a topic and save the lesson first.');
  return withContentActor(pool,actor,async client=>{
    const images=await usableImages(client,actor,assetIds,doc.pages.map(item=>item.assetId).filter(Boolean));
    const limit=await consumeLimit(pool,`ai-request:${actor}`,30,3600);
    if(!limit.allowed) throw new ContentError('Too many AI requests were made. Please try again later.',429);
    const topic=(await client.query('SELECT t.title,s.name AS subject FROM topic t JOIN subject s ON s.id=t.subject_id WHERE t.id=$1',[doc.topicId])).rows[0];
    if(!topic) throw new ContentError('Choose a topic and save the lesson first.');
    const template=(await currentPrompts(client)).details;
    const pageCount=assetIds.length as 1|2;
    const detailsBrief=fillPrompt(template,{subject:topic.subject,topic:topic.title,ageMin:String(doc.ageMin),ageMax:String(doc.ageMax),difficulty:doc.difficulty,lessonType:activityStyles[doc.activityType],paperSize:'A4',orientation:images[0].width>images[0].height?'landscape':'portrait',prompt:notes||noDetails,pageCount:String(pageCount)});
    return queue(client,actor,config,'details_refresh',{kind:'details_refresh',revisionId,assetIds,goal:notes,notes:'',topicId:doc.topicId,ageMin:doc.ageMin,ageMax:doc.ageMax,difficulty:doc.difficulty,activityStyle:doc.activityType,pageCount,detailsBrief});
  });
}

// The lesson's redraws and refreshes the admin has not used or set aside yet, newest first.
export async function lessonTools(pool:Pool,actor:string,revisionId:string):Promise<LessonTool[]>{
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const rows=(await client.query(`SELECT g.id,g.kind,g.status,g.input,g.checkpoint,g.outcome,g.created_at,
      (SELECT jsonb_build_object('id',a.id,'filename',a.filename,'width',a.width,'height',a.height,'origin',a.origin,'rights',a.rights,'licence',a.licence) FROM media_asset a WHERE a.id::text=g.checkpoint->'pages'->0->>'assetId') AS asset
      FROM generation_request g WHERE g.kind IN ('page_edit','details_refresh') AND g.input->>'revisionId'=$1 AND g.resolution IS NULL AND g.created_at>now()-interval '7 days' ORDER BY g.created_at DESC LIMIT 10`,[revisionId])).rows;
    return rows.map(row=>{
      const input=row.input as PageEditInput|DetailsRefreshInput,checkpoint=row.checkpoint as Checkpoint,details=checkpoint.details;
      const ready=row.status==='ready_for_review';
      return {id:row.id,kind:row.kind,status:row.status,outcome:row.outcome??'',createdAt:new Date(row.created_at).toISOString(),page:input.kind==='page_edit'?input.page:null,change:input.goal,source:input.kind==='page_edit'?input.assetId:null,
        candidate:ready&&row.asset?row.asset:null,
        details:ready&&details?{title:details.lesson.title,description:details.lesson.description,minutes:details.lesson.minutes,objectives:details.lesson.objectives,prerequisites:details.lesson.prerequisites,tags:details.lesson.tags,parentGuidance:details.lesson.parentGuidance,answers:details.lesson.answers,narration:details.lesson.narration,alts:details.alts,notes:details.notes}:null};
    });
  });
}

export async function resolveLessonTool(pool:Pool,actor:string,revisionId:string,body:unknown){
  const v=(body&&typeof body==='object'?body:{}) as Record<string,unknown>;
  if(typeof v.requestId!=='string'||!['used','dismissed'].includes(String(v.resolution))) throw new ContentError('Check the request and try again.');
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const result=await client.query("UPDATE generation_request SET resolution=$3 WHERE id::text=$1 AND input->>'revisionId'=$2 AND kind IN ('page_edit','details_refresh') AND status NOT IN ('queued','running') AND resolution IS NULL",[v.requestId,revisionId,v.resolution]);
    if(!result.rowCount) throw new ContentError('This AI result is no longer waiting for you.',409);
  });
}
