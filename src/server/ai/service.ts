import type {Pool,PoolClient} from 'pg';
import type {AiConfig} from '@/config/ai';
import {ContentError} from '@/features/authoring/document';
import {activityStyles,lessonCountText,defaultCoverTemplate,defaultDetailsTemplate,defaultEditTemplate,defaultNarrationRules,defaultPageRules,defaultPageTwoTemplate,defaultPathRules,defaultPathTemplate,defaultPromptTemplate,defaultSafetyRules,defaultUploadTemplate,defaultWritingRules,fillPrompt,noDetails,pageTwoText,validateCoverNotes,validateCoverTemplate,validateDetailsTemplate,validateEditTemplate,validateNarrationRules,validatePageRules,validatePageTwoTemplate,validateGenerationInput,validatePathGenerationInput,validatePathRules,validatePathTemplate,validatePromptTemplate,validateUploadGenerationInput,validateUploadTemplate,validateSafetyRules,validateWritingRules,lookValues,requestPointer,requestText,type GenerationInput,type PathCoverInput,type PromptRules} from '@/features/ai/input';
import {uuidPattern} from '@/features/authoring/document';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';
import {consumeLimit} from '../auth/rate-limit';
import {ensureTopic} from '../subjects/service';
import {PROMPT_VERSION} from './prompts';
import {applyChoice,ended,optionsFor,type ModelChoice} from '@/config/ai-models';

// Every prompt an admin can edit on the AI pilot page: its column, validator and Entrello's default. A null column uses the default.
export const promptSettings={
  safety:{column:'safety_rules',validate:validateSafetyRules,fallback:defaultSafetyRules},
  image:{column:'prompt_template',validate:validatePromptTemplate,fallback:defaultPromptTemplate},
  pageTwo:{column:'page_two_template',validate:validatePageTwoTemplate,fallback:defaultPageTwoTemplate},
  pageRules:{column:'page_rules',validate:validatePageRules,fallback:defaultPageRules},
  details:{column:'details_template',validate:validateDetailsTemplate,fallback:defaultDetailsTemplate},
  writing:{column:'writing_rules',validate:validateWritingRules,fallback:defaultWritingRules},
  narration:{column:'narration_rules',validate:validateNarrationRules,fallback:defaultNarrationRules},
  upload:{column:'upload_template',validate:validateUploadTemplate,fallback:defaultUploadTemplate},
  edit:{column:'edit_template',validate:validateEditTemplate,fallback:defaultEditTemplate},
  path:{column:'path_template',validate:validatePathTemplate,fallback:defaultPathTemplate},
  pathRules:{column:'path_rules',validate:validatePathRules,fallback:defaultPathRules},
  cover:{column:'cover_template',validate:validateCoverTemplate,fallback:defaultCoverTemplate}
} as const;
export type PromptKind=keyof typeof promptSettings;
export type PromptTexts=Record<PromptKind,string>;
// The prompts as they are now, with the defaults filled in. Each request keeps a copy of the ones it uses.
export async function currentPrompts(client:PoolClient):Promise<PromptTexts>{
  const row=(await client.query('SELECT * FROM ai_pilot_control')).rows[0]??{};
  return Object.fromEntries(Object.entries(promptSettings).map(([kind,setting])=>[kind,(row[setting.column]??setting.fallback) as string])) as PromptTexts;
}
// The models chosen on the AI pilot page, over the deployment defaults.
export async function modelChoice(client:PoolClient):Promise<ModelChoice>{
  const row=(await client.query('SELECT text_model,image_model,image_quality FROM ai_pilot_control')).rows[0]??{};
  return {text:row.text_model??null,image:row.image_model??null,quality:row.image_quality??null};
}
export const chosenConfig=async(client:PoolClient,config:AiConfig)=>applyChoice(config,await modelChoice(client));
// For admin pages: the configuration new requests will use.
export async function aiConfigFor(pool:Pool,actor:string,config:AiConfig){return withContentActor(pool,actor,async client=>{await assertAdmin(client);return chosenConfig(client,config);});}
// The text model, image model and image quality a request of this kind keeps. Null for the parts it does not use.
export function requestModels(kind:'lesson'|'path'|'upload'|'path_cover'|'page_edit'|'details_refresh',config:AiConfig):[string|null,string|null,string|null]{
  const text=['lesson','path','upload','details_refresh'].includes(kind),image=['lesson','path','path_cover','page_edit'].includes(kind);
  return [text?config.models.text:null,image?config.models.image:null,image?config.imageQuality:null];
}
// {text, image, quality}: a model id from the list (or the deployment default), or null for the default.
export async function setModelChoice(pool:Pool,actor:string,config:AiConfig,body:unknown){
  const v=(body&&typeof body==='object'&&!Array.isArray(body)?body:{}) as Record<string,unknown>;
  if(Object.keys(v).some(key=>!['text','image','quality'].includes(key))) throw new ContentError('Check the models and try again.');
  const model=(kind:'text'|'image')=>{
    const value=v[kind];if(value===null||value===undefined) return null;
    const option=optionsFor(kind,config).find(item=>item.id===value);
    if(!option) throw new ContentError(`Choose one of the listed ${kind} models.`);
    if(ended(option)) throw new ContentError(`${option.id} has been shut down by the provider. Choose another ${kind} model.`);
    if(!config.prices[option.id]) throw new ContentError(`Add a price for ${option.id} in AI_PRICING_JSON before choosing it.`);
    return option.id;
  };
  const quality=v.quality===null||v.quality===undefined?null:v.quality;
  if(quality!==null&&!['low','medium','high'].includes(quality as string)) throw new ContentError('Choose low, medium or high image quality.');
  const choice={text:model('text'),image:model('image'),quality};
  return withContentActor(pool,actor,async client=>{await assertAdmin(client);
    await client.query('UPDATE ai_pilot_control SET text_model=$1,image_model=$2,image_quality=$3,updated_by=$4,updated_at=now()',[choice.text,choice.image,choice.quality,actor]);});
}
export const lessonRules=(prompts:PromptTexts):PromptRules=>({page:prompts.pageRules,writing:prompts.writing,narration:prompts.narration});
// The page templates' values: the lesson's choices and its look.
export const pageValues=(input:GenerationInput,topic:{subject:string;title:string})=>({subject:topic.subject,topic:topic.title,ageMin:String(input.ageMin),ageMax:String(input.ageMax),difficulty:input.difficulty??'',lessonType:activityStyles[input.activityStyle],paperSize:input.paperSize??'A4',orientation:input.orientation??'portrait',prompt:requestPointer,...lookValues(input)});

// Both kinds share the queue, budget and trace. A path request plans lessons; a lesson request may fill one planned lesson.
export async function createGenerationRequest(pool:Pool,actor:string,config:AiConfig,body:unknown){
  if(!!body&&typeof body==='object'&&(body as {kind?:unknown}).kind==='upload') return createUploadRequest(pool,actor,config,body);
  const path=!!body&&typeof body==='object'&&(body as {kind?:unknown}).kind==='path';
  const {subjectId,newTopic,...input}=path?validatePathGenerationInput(body):validateGenerationInput(body);
  if(config.problem) throw new ContentError(config.problem,503);
  if(!config.enabled) throw new ContentError('The AI pilot is switched off. Set AI_PILOT_ENABLED=true to use it.',503);
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    if((await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new ContentError(`The AI pilot is paused. Resume it before creating a ${path?'learning path':'lesson'}.`,409);
    if(!newTopic&&!(await client.query('SELECT FROM topic WHERE id=$1',[input.topicId])).rowCount) throw new ContentError('Choose a subject and topic.');
    const planned='plannedLessonId' in input?input.plannedLessonId:undefined;
    if(planned&&!(await client.query('SELECT FROM path_planned_lesson WHERE id=$1',[planned])).rowCount) throw new ContentError('This planned lesson could not be found. It may have been added to the path already.',404);
    const limit=await consumeLimit(pool,`ai-request:${actor}`,30,3600);
    if(!limit.allowed) throw new ContentError('Too many AI requests were made. Please try again later.',429);
    if(newTopic) input.topicId=await ensureTopic(client,subjectId!,newTopic);
    const topic=(await client.query('SELECT t.title,s.name AS subject FROM topic t JOIN subject s ON s.id=t.subject_id WHERE t.id=$1',[input.topicId])).rows[0];
    const prompts=await currentPrompts(client),chosen=await chosenConfig(client,config);
    input.safetyRules=prompts.safety;
    if(input.kind==='path'){
      input.rules={path:prompts.pathRules};input.coverTemplate=prompts.cover;
      input.brief=fillPrompt(prompts.path,{subject:topic.subject,topic:topic.title,ageMin:String(input.ageMin),ageMax:String(input.ageMax),lessonCount:lessonCountText(input.lessonCount),prompt:input.goal||noDetails});
      return (await client.query("INSERT INTO generation_request(owner_id,input,provider,prompt_version,kind,text_model,image_model,image_quality) VALUES($1,$2,$3,$4,'path',$5,$6,$7) RETURNING id",[actor,JSON.stringify(input),config.provider,PROMPT_VERSION,...requestModels('path',chosen)])).rows[0] as {id:string};
    }
    delete input.plannedLessonId;
    // The creator's request opens each page prompt, so the page templates' {prompt} only points back to it.
    const values=pageValues(input,topic),request=requestText(input);
    input.rules=lessonRules(prompts);input.requestFirst=true;
    input.brief=fillPrompt(prompts.image,values);
    input.detailsBrief=fillPrompt(prompts.details,{...values,prompt:request,pageCount:String(input.pageCount??1)});
    if(input.pageTwo) input.pageTwoBrief=fillPrompt(prompts.pageTwo,{...values,activity:pageTwoText(input.pageTwo)});
    const created=(await client.query("INSERT INTO generation_request(owner_id,input,provider,prompt_version,text_model,image_model,image_quality) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",[actor,JSON.stringify(input),config.provider,PROMPT_VERSION,...requestModels('lesson',chosen)])).rows[0] as {id:string};
    if(planned) await client.query('UPDATE path_planned_lesson SET request_id=$2 WHERE id=$1',[planned,created.id]);
    return created;
  });
}

// An upload request reads finished pages the admin uploaded; the AI writes every lesson field and picks the subject and topic.
async function createUploadRequest(pool:Pool,actor:string,config:AiConfig,body:unknown){
  const input=validateUploadGenerationInput(body);
  if(config.problem) throw new ContentError(config.problem,503);
  if(!config.enabled) throw new ContentError('The AI pilot is switched off. Set AI_PILOT_ENABLED=true to use it.',503);
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    if((await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new ContentError('The AI pilot is paused. Resume it before creating a lesson.',409);
    const found=(await client.query("SELECT count(*)::int AS n FROM media_asset WHERE id=ANY($1::uuid[]) AND owner_id=$2 AND state='ready'",[input.assetIds,actor])).rows[0].n;
    if(found!==input.assetIds.length) throw new ContentError('Upload the lesson pages again. One of them could not be found.');
    const limit=await consumeLimit(pool,`ai-request:${actor}`,30,3600);
    if(!limit.allowed) throw new ContentError('Too many AI requests were made. Please try again later.',429);
    const prompts=await currentPrompts(client);
    input.safetyRules=prompts.safety;input.rules={writing:prompts.writing,narration:prompts.narration};
    input.brief=fillPrompt(prompts.upload,{pageCount:String(input.assetIds.length),prompt:input.goal||noDetails});
    return (await client.query("INSERT INTO generation_request(owner_id,input,provider,prompt_version,kind,text_model,image_model,image_quality) VALUES($1,$2,$3,$4,'upload',$5,$6,$7) RETURNING id",[actor,JSON.stringify(input),config.provider,PROMPT_VERSION,...requestModels('upload',await chosenConfig(client,config))])).rows[0] as {id:string};
  });
}

// A new cover for a Entrello path, drawn from the path as it is now. The cover replaces the old one when it is ready.
export async function createCoverRequest(pool:Pool,actor:string,config:AiConfig,pathRevisionId:string,body:unknown){
  if(!uuidPattern.test(pathRevisionId)) throw new ContentError('This path could not be found.',404);
  const v=(body&&typeof body==='object'&&!Array.isArray(body)?body:{}) as Record<string,unknown>;
  if(Object.keys(v).some(key=>key!=='notes')) throw new ContentError('Check the request and try again.');
  const notes=validateCoverNotes(v.notes??'');
  if(config.problem) throw new ContentError(config.problem,503);
  if(!config.enabled) throw new ContentError('The AI pilot is switched off. Set AI_PILOT_ENABLED=true to use it.',503);
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    if((await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new ContentError('The AI pilot is paused. Resume it on the AI pilot page first.',409);
    const path=(await client.query(`SELECT r.title,r.description,r.goal,r.age_min,r.age_max,r.status,p.kind,s.name AS subject,
      (SELECT t.title FROM path_planned_lesson pl JOIN topic t ON t.id=pl.topic_id WHERE pl.path_id=p.id ORDER BY pl.position LIMIT 1) AS topic,
      array(SELECT title FROM (SELECT l.title,i.position FROM path_item i JOIN lesson_revision l ON l.id=i.lesson_revision_id WHERE i.path_revision_id=r.id UNION ALL SELECT pl.title,1000+pl.position FROM path_planned_lesson pl WHERE pl.path_id=p.id) t ORDER BY position) AS lessons
      FROM path_revision r JOIN learning_path p ON p.id=r.path_id JOIN subject s ON s.id=p.subject_id WHERE r.id=$1`,[pathRevisionId])).rows[0];
    if(!path) throw new ContentError('This path could not be found.',404);
    if(path.kind!=='curated') throw new ContentError('Only Entrello paths have a cover image.',409);
    if(path.status==='withdrawn') throw new ContentError('This path was withdrawn. Duplicate it as a new path to rework it.',409);
    if((await client.query("SELECT FROM generation_request WHERE kind='path_cover' AND input->>'pathRevisionId'=$1 AND status IN ('queued','running')",[pathRevisionId])).rowCount) throw new ContentError('A new cover is already being drawn.',409);
    const limit=await consumeLimit(pool,`ai-request:${actor}`,30,3600);
    if(!limit.allowed) throw new ContentError('Too many AI requests were made. Please try again later.',429);
    const prompts=await currentPrompts(client);
    const brief=fillPrompt(prompts.cover,{title:path.title,subject:path.subject,topic:path.topic??path.subject,ageMin:String(path.age_min),ageMax:String(path.age_max),summary:path.description||path.goal,goal:path.goal||path.description,lessons:(path.lessons as string[]).join('; ')||'Not planned yet.',prompt:notes||noDetails});
    const input:PathCoverInput={kind:'path_cover',pathRevisionId,goal:notes,notes:'',brief,safetyRules:prompts.safety};
    return (await client.query("INSERT INTO generation_request(owner_id,input,provider,prompt_version,kind,text_model,image_model,image_quality) VALUES($1,$2,$3,$4,'path_cover',$5,$6,$7) RETURNING id",[actor,JSON.stringify(input),config.provider,PROMPT_VERSION,...requestModels('path_cover',await chosenConfig(client,config))])).rows[0] as {id:string};
  });
}

// The admin's own AI requests that are running or finished in the last 15 minutes, for the notice shown on every page.
// href is where the result opens: the draft, the path, the lesson a redraw or refresh belongs to, or the trace if it failed.
export type AiActivityItem={id:string;kind:string;status:string;label:string;active:boolean;href:string;finishedAt:string|null};
export async function aiActivity(pool:Pool,actor:string):Promise<AiActivityItem[]>{
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const rows=(await client.query(`SELECT g.id,g.kind,g.status,g.input,g.revision_id,g.path_revision_id,g.completed_at,(SELECT t.title FROM topic t WHERE t.id::text=g.input->>'topicId') AS topic,
      coalesce((SELECT r.title FROM lesson_revision r WHERE r.id=g.revision_id),(SELECT r.title FROM path_revision r WHERE r.id=g.path_revision_id),(SELECT r.title FROM lesson_revision r WHERE r.id::text=g.input->>'revisionId'),(SELECT r.title FROM path_revision r WHERE r.id::text=g.input->>'pathRevisionId')) AS title
      FROM generation_request g WHERE g.owner_id=$1 AND g.kind<>'read_aloud' AND (g.status IN ('queued','running') OR g.completed_at>now()-interval '15 minutes') ORDER BY g.created_at DESC LIMIT 10`,[actor])).rows;
    return rows.map(row=>{
      const active=['queued','running'].includes(row.status),ok=row.status==='ready_for_review',name=row.title??row.topic??'your lesson';
      const label=row.kind==='path'?`learning path “${name}”`:row.kind==='path_cover'?`cover for “${name}”`:row.kind==='page_edit'?`page ${row.input.page} of “${name}”`:row.kind==='details_refresh'?`details of “${name}”`:`lesson “${name}”`;
      const href=!ok&&!active?`/admin/ai/${row.id}`:row.kind==='path_cover'?`/admin/paths/${row.input.pathRevisionId}`:row.kind==='path'?(row.path_revision_id?`/admin/paths/${row.path_revision_id}`:`/admin/paths/creating/${row.id}`)
        :row.kind==='page_edit'||row.kind==='details_refresh'?`/admin/lessons/${row.input.revisionId}`:row.revision_id?`/admin/lessons/${row.revision_id}`:`/admin/lessons/creating/${row.id}`;
      return {id:row.id,kind:row.kind,status:row.status,label,active,href,finishedAt:row.completed_at?new Date(row.completed_at).toISOString():null};
    });
  });
}

export async function pilotSettings(pool:Pool,actor:string){return withContentActor(pool,actor,async client=>{await assertAdmin(client);const paused=!!(await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused,prompts=await currentPrompts(client);return {paused,promptTemplate:prompts.image,pathTemplate:prompts.path,pageTwoTemplate:prompts.pageTwo};});}
// A null value returns to Entrello's default.
export async function setPromptTemplate(pool:Pool,actor:string,value:unknown,kind:PromptKind='image'){const setting=promptSettings[kind],template=value===null?null:setting.validate(value);return withContentActor(pool,actor,async client=>{await assertAdmin(client);await client.query(`UPDATE ai_pilot_control SET ${setting.column}=$1,updated_by=$2,updated_at=now()`,[template,actor]);});}

export async function pilotOverview(pool:Pool,actor:string,config:AiConfig){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const control=(await client.query('SELECT paused FROM ai_pilot_control')).rows[0],prompts=await currentPrompts(client);
    const spend=(await client.query('SELECT ai_month_spend($1)::float AS month',[config.provider])).rows[0];
    const stats=(await client.query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE status='ready_for_review' AND kind<>'read_aloud')::int AS ready,count(*) FILTER (WHERE status='ready_for_review' AND kind='read_aloud')::int AS audio,count(*) FILTER (WHERE status='blocked')::int AS blocked,
      count(*) FILTER (WHERE status IN ('failed','budget_stopped'))::int AS failed,
      avg(total_cost_usd) FILTER (WHERE status='ready_for_review' AND kind='lesson')::float AS avg_cost,
      avg(extract(epoch FROM completed_at-started_at)) FILTER (WHERE status='ready_for_review' AND kind='lesson')::float AS avg_seconds,
      avg(evaluation_rating)::float AS avg_rating,count(*) FILTER (WHERE evaluation_usable)::int AS usable,count(evaluation_rating)::int AS evaluated
      FROM generation_request WHERE provider=$1`,[config.provider])).rows[0];
    const requests=(await client.query(`SELECT g.id,g.kind,g.status,g.input,g.total_cost_usd::float AS cost,g.created_at,g.completed_at,g.revision_id,g.path_revision_id,g.outcome,g.evaluation_rating,g.text_model,g.image_model,g.image_quality,g.voice_model,g.voice_name,
      coalesce((SELECT r.title FROM lesson_revision r WHERE r.id=g.revision_id),(SELECT r.title FROM path_revision r WHERE r.id=g.path_revision_id),(SELECT r.title FROM lesson_revision r WHERE g.kind='read_aloud' AND r.id::text=g.input->>'revisionId')) AS title,(SELECT t.title FROM topic t WHERE t.id=(g.input->>'topicId')::uuid) AS topic
      FROM generation_request g ORDER BY g.created_at DESC LIMIT 50`)).rows;
    return {paused:!!control?.paused,prompts,monthSpend:Number(spend.month),stats,requests};
  });
}

// Filters for the Requests tab. Each is optional; with none, the numbers match the overview.
export const REQUEST_KINDS={lesson:'New lessons',upload:'From uploaded pages',page_edit:'Page redraws',details_refresh:'Details refreshes',path:'Learning paths',path_cover:'Path covers',read_aloud:'Read-aloud audio'} as const;
export const REQUEST_STATUSES={ready_for_review:'Draft ready',blocked:'Blocked',failed:'Failed',budget_stopped:'Budget stop',queued:'Queued',running:'Working',paused:'Paused'} as const;
export type RequestFilters={model?:string;kind?:keyof typeof REQUEST_KINDS;status?:keyof typeof REQUEST_STATUSES;quality?:'low'|'medium'|'high';from?:string;to?:string};
const day=/^\d{4}-\d{2}-\d{2}$/;
// Unknown or malformed values are dropped, so a hand-edited address still shows something sensible.
export function readRequestFilters(query:Record<string,string|string[]|undefined>):RequestFilters{
  const one=(key:string)=>{const value=query[key];return typeof value==='string'&&value.trim()?value.trim():undefined;};
  const model=one('model'),kind=one('kind'),status=one('status'),quality=one('quality'),from=one('from'),to=one('to');
  return {model:model&&model.length<=100?model:undefined,kind:kind&&Object.hasOwn(REQUEST_KINDS,kind)?kind as RequestFilters['kind']:undefined,status:status&&Object.hasOwn(REQUEST_STATUSES,status)?status as RequestFilters['status']:undefined,
    quality:quality&&['low','medium','high'].includes(quality)?quality as RequestFilters['quality']:undefined,from:from&&day.test(from)?from:undefined,to:to&&day.test(to)?to:undefined};
}
const imageStages="('page_image','page_edit','cover_image')";
export type ModelRow={model:string;role:'text'|'image'|'voice';quality:string;requests:number;ready:number;blocked:number;failed:number;avg_rating:number|null;usable:number;evaluated:number;calls:number;avg_cost:number|null;total_cost:number;avg_ms:number|null};
// The Requests tab: the overview's numbers for the filtered requests, the same split by model, and the requests themselves.
// Average cost and time are per finished request of the chosen kind (new lessons when no kind is chosen), as on the overview.
export async function requestAnalytics(pool:Pool,actor:string,config:AiConfig,filters:RequestFilters){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const params:unknown[]=[config.provider],where=['g.provider=$1'],add=(sql:string,value:unknown)=>{params.push(value);where.push(sql.replaceAll('?',`$${params.length}`));};
    if(filters.model) add('(g.text_model=? OR g.image_model=? OR g.voice_model=?)',filters.model);
    if(filters.kind) add('g.kind=?',filters.kind);
    if(filters.status) add('g.status=?',filters.status);
    if(filters.quality) add('g.image_quality=?',filters.quality);
    if(filters.from) add('g.created_at>=?::date',filters.from);
    if(filters.to) add('g.created_at<?::date+1',filters.to);
    const filtered=`SELECT g.* FROM generation_request g WHERE ${where.join(' AND ')}`,kind=`$${params.length+1}`;
    const stats=(await client.query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE status='ready_for_review' AND kind<>'read_aloud')::int AS ready,count(*) FILTER (WHERE status='ready_for_review' AND kind='read_aloud')::int AS audio,count(*) FILTER (WHERE status='blocked')::int AS blocked,
      count(*) FILTER (WHERE status IN ('failed','budget_stopped'))::int AS failed,coalesce(sum(total_cost_usd),0)::float AS spend,
      avg(total_cost_usd) FILTER (WHERE status='ready_for_review' AND kind=${kind})::float AS avg_cost,
      avg(extract(epoch FROM completed_at-started_at)) FILTER (WHERE status='ready_for_review' AND kind=${kind})::float AS avg_seconds,
      avg(evaluation_rating)::float AS avg_rating,count(*) FILTER (WHERE evaluation_usable)::int AS usable,count(evaluation_rating)::int AS evaluated
      FROM (${filtered}) g`,[...params,filters.kind??'lesson'])).rows[0];
    const used=(await client.query(`WITH f AS (${filtered}),u AS (SELECT text_model AS model,'text' AS role,'' AS quality,status,evaluation_rating,evaluation_usable FROM f WHERE text_model IS NOT NULL
        UNION ALL SELECT image_model,'image',coalesce(image_quality,''),status,evaluation_rating,evaluation_usable FROM f WHERE image_model IS NOT NULL
        UNION ALL SELECT voice_model,'voice',coalesce(voice_name,''),status,evaluation_rating,evaluation_usable FROM f WHERE voice_model IS NOT NULL)
      SELECT model,role,quality,count(*)::int AS requests,count(*) FILTER (WHERE status='ready_for_review')::int AS ready,count(*) FILTER (WHERE status='blocked')::int AS blocked,
        count(*) FILTER (WHERE status IN ('failed','budget_stopped'))::int AS failed,avg(evaluation_rating)::float AS avg_rating,count(*) FILTER (WHERE evaluation_usable)::int AS usable,count(evaluation_rating)::int AS evaluated
      FROM u GROUP BY 1,2,3`,params)).rows;
    // Calls are counted per model from the trace, so a request that used two models adds to both rows.
    const calls=(await client.query(`WITH f AS (${filtered}) SELECT a.model,CASE WHEN a.stage IN ${imageStages} THEN 'image' WHEN a.stage='read_aloud' THEN 'voice' ELSE 'text' END AS role,CASE WHEN a.stage IN ${imageStages} THEN coalesce(a.parameters->>'quality','') WHEN a.stage='read_aloud' THEN coalesce(a.parameters->>'voice','') ELSE '' END AS quality,
        count(*)::int AS calls,coalesce(sum(coalesce(a.cost_usd,a.estimated_usd)),0)::float AS total_cost,avg(coalesce(a.cost_usd,a.estimated_usd))::float AS avg_cost,avg(a.latency_ms)::float AS avg_ms
      FROM generation_attempt a JOIN f ON f.id=a.request_id WHERE a.status='succeeded' AND a.stage NOT LIKE '%moderation' GROUP BY 1,2,3`,params)).rows;
    const key=(row:{model:string;role:string;quality:string})=>`${row.role}|${row.model}|${row.quality}`,byKey=new Map(calls.map(row=>[key(row),row]));
    const byModel:ModelRow[]=used.map(row=>{const c=byKey.get(key(row));return {...row,calls:c?.calls??0,avg_cost:c?.avg_cost??null,total_cost:c?.total_cost??0,avg_ms:c?.avg_ms??null};})
      .sort((a,b)=>b.role.localeCompare(a.role)||b.requests-a.requests||a.model.localeCompare(b.model));
    const requests=(await client.query(`SELECT g.id,g.kind,g.status,g.input,g.total_cost_usd::float AS cost,g.created_at,g.completed_at,g.revision_id,g.path_revision_id,g.outcome,g.evaluation_rating,g.text_model,g.image_model,g.image_quality,g.voice_model,g.voice_name,
      coalesce((SELECT r.title FROM lesson_revision r WHERE r.id=g.revision_id),(SELECT r.title FROM path_revision r WHERE r.id=g.path_revision_id),(SELECT r.title FROM lesson_revision r WHERE g.kind='read_aloud' AND r.id::text=g.input->>'revisionId')) AS title,(SELECT t.title FROM topic t WHERE t.id=(g.input->>'topicId')::uuid) AS topic
      FROM (${filtered}) g ORDER BY g.created_at DESC LIMIT 50`,params)).rows;
    const models=(await client.query('SELECT DISTINCT model FROM (SELECT text_model AS model FROM generation_request UNION SELECT image_model FROM generation_request UNION SELECT voice_model FROM generation_request) m WHERE model IS NOT NULL ORDER BY model')).rows.map(row=>row.model as string);
    return {stats,byModel,requests,models};
  });
}

export async function getGenerationRequest(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const request=(await client.query(`SELECT g.*,g.total_cost_usd::float AS cost,(SELECT t.title FROM topic t WHERE t.id=(g.input->>'topicId')::uuid) AS topic,
      (SELECT s.name FROM topic t JOIN subject s ON s.id=t.subject_id WHERE t.id=(g.input->>'topicId')::uuid) AS subject,
      (SELECT r.title FROM lesson_revision r WHERE g.kind='read_aloud' AND r.id::text=g.input->>'revisionId') AS lesson_title
      FROM generation_request g WHERE g.id=$1`,[id])).rows[0];
    if(!request) throw new ContentError('This AI request could not be found.',404);
    const attempts=(await client.query(`SELECT id,stage,page_number,iteration,try_number,provider,model,prompt_version,system_prompt,user_prompt,parameters,response,asset_id,provider_request_id,
      text_input_tokens,cached_input_tokens,image_input_tokens,output_tokens,image_output_tokens,reasoning_tokens,estimated_usd::float AS estimated,cost_usd::float AS cost,cost_basis,status,error,latency_ms,created_at
      FROM generation_attempt WHERE request_id=$1 ORDER BY seq`,[id])).rows;
    return {request,attempts};
  });
}

export async function evaluateGenerationRequest(pool:Pool,actor:string,id:string,body:unknown){
  const v=(body&&typeof body==='object'?body:{}) as Record<string,unknown>;
  const rating=Number(v.rating),notes=typeof v.notes==='string'?v.notes.trim():'';
  if(!Number.isInteger(rating)||rating<1||rating>5) throw new ContentError('Choose a quality rating from 1 to 5.');
  if(typeof v.usable!=='boolean') throw new ContentError('Say whether the draft was usable.');
  if(notes.length>2000) throw new ContentError('Keep evaluation notes under 2,000 characters.');
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const result=await client.query("UPDATE generation_request SET evaluation_rating=$2,evaluation_usable=$3,evaluation_notes=$4,evaluated_at=now() WHERE id=$1 AND status IN ('ready_for_review','blocked','failed','budget_stopped')",[id,rating,v.usable,notes]);
    if(!result.rowCount) throw new ContentError('Evaluate a request after it has finished.',409);
  });
}
// Re-queue keeps checkpoints, so completed stages are not paid for again. Blocked requests stay blocked.
export async function resumeGenerationRequest(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    if((await client.query("SELECT FROM generation_request WHERE id=$1 AND kind='read_aloud'",[id])).rowCount) throw new ContentError('Read-aloud audio cannot be resumed. Generate it again in Lesson Studio.',409);
    const result=await client.query("UPDATE generation_request SET status='queued',outcome='',completed_at=null WHERE id=$1 AND status IN ('failed','budget_stopped','paused')",[id]);
    if(!result.rowCount) throw new ContentError('Only failed, paused or budget-stopped requests can be resumed.',409);
  });
}
export async function setPilotPaused(pool:Pool,actor:string,paused:boolean){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    await client.query('UPDATE ai_pilot_control SET paused=$1,updated_by=$2,updated_at=now()',[paused,actor]);
    if(!paused) await client.query("UPDATE generation_request SET status='queued',outcome='' WHERE status='paused'");
  });
}

// Spreadsheet-safe CSV: quote every cell and neutralise leading formula characters.
function csv(rows:Record<string,unknown>[],columns:string[]){
  const cell=(value:unknown)=>{let text=value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value);if(/^[=+\-@\t\r]/.test(text))text=`'${text}`;return `"${text.replaceAll('"','""')}"`;};
  return [columns.join(','),...rows.map(row=>columns.map(column=>cell(row[column])).join(','))].join('\r\n');
}
export async function exportPilotCsv(pool:Pool,actor:string,kind:'requests'|'attempts'){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    if(kind==='requests'){
      const columns=['id','kind','status','provider','text_model','image_model','image_quality','voice_model','voice_name','prompt_version','subject','topic','age_min','age_max','page_count','lesson_count','activity_style','goal','notes','total_cost_usd','duration_seconds','attempt_count','page_regenerations','first_pass_reviews','revision_id','path_revision_id','outcome','evaluation_rating','evaluation_usable','evaluation_notes','created_at','completed_at'];
      const rows=(await client.query(`SELECT g.id,g.kind,g.status,g.provider,g.text_model,g.image_model,g.image_quality,g.voice_model,g.voice_name,g.prompt_version,s.name AS subject,t.title AS topic,g.input->>'ageMin' AS age_min,g.input->>'ageMax' AS age_max,g.input->>'pageCount' AS page_count,g.input->>'lessonCount' AS lesson_count,
        g.input->>'activityStyle' AS activity_style,g.input->>'goal' AS goal,g.input->>'notes' AS notes,g.total_cost_usd,extract(epoch FROM g.completed_at-g.started_at) AS duration_seconds,
        (SELECT count(*) FROM generation_attempt a WHERE a.request_id=g.id) AS attempt_count,(SELECT count(*) FROM generation_attempt a WHERE a.request_id=g.id AND a.stage='page_image' AND a.iteration>1 AND a.status='succeeded') AS page_regenerations,
        (SELECT count(*) FROM generation_attempt a WHERE a.request_id=g.id AND a.stage='image_review' AND a.iteration=1 AND a.response->>'verdict'='pass') AS first_pass_reviews,
        g.revision_id,g.path_revision_id,g.outcome,g.evaluation_rating,g.evaluation_usable,g.evaluation_notes,g.created_at,g.completed_at
        FROM generation_request g LEFT JOIN topic t ON t.id=(g.input->>'topicId')::uuid LEFT JOIN subject s ON s.id=t.subject_id ORDER BY g.created_at`)).rows;
      return csv(rows,columns);
    }
    const columns=['request_id','id','stage','page_number','iteration','try_number','provider','model','prompt_version','status','cost_basis','estimated_usd','cost_usd','latency_ms','text_input_tokens','cached_input_tokens','image_input_tokens','output_tokens','image_output_tokens','reasoning_tokens','provider_request_id','verdict','error','system_prompt','user_prompt','parameters','response','created_at'];
    const rows=(await client.query(`SELECT request_id,id,stage,page_number,iteration,try_number,provider,model,prompt_version,status,cost_basis,estimated_usd,cost_usd,latency_ms,text_input_tokens,cached_input_tokens,image_input_tokens,
      output_tokens,image_output_tokens,reasoning_tokens,provider_request_id,response->>'verdict' AS verdict,error,system_prompt,user_prompt,parameters,response,created_at FROM generation_attempt ORDER BY seq`)).rows;
    return csv(rows,columns);
  });
}
