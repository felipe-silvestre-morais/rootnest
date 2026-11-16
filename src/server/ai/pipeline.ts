import sharp from 'sharp';
import type {Pool,PoolClient} from 'pg';
import type {AiConfig} from '@/config/ai';
import {applyChoice} from '@/config/ai-models';
import {defaultCoverTemplate,fillPrompt,noDetails,type DetailsRefreshInput,type GenerationInput,type PageEditInput,type PathCoverInput,type PathGenerationInput,type UploadGenerationInput} from '@/features/ai/input';
import {requestBlocked} from '@/features/ai/sanitize';
import {withContentActor} from '../db/content-context';
import {createLesson} from '../authoring/service';
import {createPlannedPath,setPathCover} from '../paths/service';
import {ensureTopic} from '../subjects/service';
import {ingestImage,getAuthorisedAsset} from '../media/service';
import type {ObjectStore} from '../media/store';
import {costUsd,estimateEdit,estimateImage,estimateText,assumedImageUsage,round,EDIT_INPUT_ESTIMATE,type Usage} from './pricing';
import {ProviderError,type AiProvider,type Trace} from './provider';
import {DETAILS_SCHEMA,PATH_SCHEMA,PROMPT_VERSION,UPLOAD_SCHEMA,coverPrompt,detailsSystem,detailsUser,editPrompt,imagePrompt,pagesFor,pathSystem,pathUser,uploadSystem,uploadUser,type DetailsOutput,type PathOutput,type Review,type UploadOutput} from './prompts';
import {detailsText,normaliseDetails,normaliseUpload,DetailsError,type Details,type UploadSubject} from './details';
import {normaliseOutline,outlineText,OutlineError,type Outline} from './outline';
import {counter,histogram,log,slowSecondsBuckets} from '../observability';

const callTime=histogram('rootnest.ai.provider.call.duration','s',slowSecondsBuckets,'AI provider calls by stage, model and outcome.');
const callCost=counter('rootnest.ai.provider.cost','{USD}','AI provider spend, reported by the provider or estimated.');
const tokens=counter('rootnest.ai.tokens','{token}','AI tokens by model and type.');
const uncertain=counter('rootnest.ai.attempts.uncertain','{attempt}','AI calls that may have been billed without a result.');
function recordCall(meta:CallMeta,outcome:string,cost:number,basis:string,usage?:Usage,latencyMs?:number){
  const attrs={stage:meta.stage,model:meta.model};
  if(latencyMs!==undefined)callTime.record(latencyMs/1000,{...attrs,outcome});
  if(cost>0)callCost.add(cost,{model:meta.model,basis});
  if(outcome==='uncertain')uncertain.add(1,attrs);
  if(usage)for(const [type,value] of Object.entries(usage))if(value>0)tokens.add(value,{model:meta.model,type});
}

export type PipelineContext={pool:Pool;store:ObjectStore;provider:AiProvider;config:AiConfig};
// Each page is drawn once and checked by moderation. passed/issues, feedback and reviews come from requests made while
// a second model still reviewed each page; they are kept so those traces still read.
export type PageState={iteration:number;assetId:string|null;status:'pending'|'drawn'|'passed'|'issues';feedback?:string;reviews?:Review[]};
// plan is kept only on requests made before the pages were drawn first.
export type LegacyPlan={lesson:Details['lesson'];pages:{alt:string}[];factChecks:Details['factChecks']};
// A path request keeps its outline and the draft path it made instead of pages and details, then its cover:
// coverAssetId once drawn, or coverProblem when it could not be drawn (the path is still ready).
export type Checkpoint={inputChecked?:boolean;pagesChecked?:boolean;plan?:LegacyPlan;pages?:PageState[];details?:Details;revisionId?:string;outline?:Outline;pathRevisionId?:string;coverAssetId?:string;coverProblem?:string};
type Stage='input_moderation'|'page_edit'|'page_image'|'image_moderation'|'lesson_details'|'details_moderation'|'path_outline'|'outline_moderation'|'cover_image';
type CallMeta={stage:Stage;page?:number;iteration?:number;model:string;system?:string;user:string;parameters:object;estimate:number;fallback?:Usage};

// Ends a request with a recorded status; anything else becomes a generic failure.
export class Stop extends Error{name='Stop';constructor(public status:'blocked'|'budget_stopped'|'paused'|'failed',message:string){super(message);}}
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const MAX_TRIES=3;

export async function processRequest(base:PipelineContext,id:string,owner:string){
  const {pool}=base;
  function as<T>(run:(client:PoolClient)=>Promise<T>){return withContentActor(pool,owner,run);}
  const request=(await as(client=>client.query('SELECT input,checkpoint,text_model,image_model,image_quality FROM generation_request WHERE id=$1',[id]))).rows[0];
  if(!request) return;
  // Each request runs on the models it was made with; older requests without them use the deployment defaults.
  const ctx={...base,config:applyChoice(base.config,{text:request.text_model,image:request.image_model,quality:request.image_quality})};
  // A call left unsettled by a stopped worker may have been billed: keep its estimate for reconciliation.
  await as(client=>client.query("UPDATE generation_attempt SET status='uncertain',cost_usd=estimated_usd,cost_basis='estimated',error='The worker stopped before this call settled. Reconcile with the provider dashboard.',settled_at=now() WHERE request_id=$1 AND status='started'",[id]));
  const input=request.input as GenerationInput|PathGenerationInput|UploadGenerationInput|PageEditInput|DetailsRefreshInput|PathCoverInput,checkpoint=request.checkpoint as Checkpoint;
  const save=()=>as(client=>client.query('UPDATE generation_request SET checkpoint=$2,locked_until=now()+interval \'15 minutes\' WHERE id=$1',[id,JSON.stringify(checkpoint)]));
  const price=(model:string)=>ctx.config.prices[model];

  // Reserve worst-case cost under a global lock, call, then settle to reported usage.
  async function call<T extends Trace>(meta:CallMeta,invoke:()=>Promise<T>,describe:(result:T)=>unknown):Promise<{result:T;attemptId:string}>{
    for(let attempt=1;;attempt++){
      const attemptId=await as(async client=>{
        await client.query("SELECT pg_advisory_xact_lock(hashtext('rootnest-ai-spend'))");
        if(!ctx.config.enabled||(await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new Stop('paused','The AI pilot is paused. Resume it to continue this request.');
        const spend=(await client.query(`SELECT ai_month_spend($1) AS month,
          coalesce(sum(coalesce(cost_usd,estimated_usd)) FILTER (WHERE request_id=$2),0) AS request FROM generation_attempt WHERE provider=$1`,[ctx.provider.name,id])).rows[0];
        if(spend.month==null) throw new Stop('budget_stopped',`Stopped before ${meta.stage}: this month's AI spend could not be read.`);
        if(Number(spend.month)+meta.estimate>ctx.config.monthlyBudgetUsd) throw new Stop('budget_stopped',`Stopped before ${meta.stage}: this month's AI budget of $${ctx.config.monthlyBudgetUsd} would be exceeded.`);
        if(Number(spend.request)+meta.estimate>ctx.config.requestMaxUsd) throw new Stop('budget_stopped',`Stopped before ${meta.stage}: this request would exceed its $${ctx.config.requestMaxUsd} limit.`);
        await client.query("UPDATE generation_request SET locked_until=now()+interval '15 minutes' WHERE id=$1",[id]);
        return (await client.query(`INSERT INTO generation_attempt(request_id,stage,page_number,iteration,try_number,provider,model,prompt_version,system_prompt,user_prompt,parameters,estimated_usd)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,[id,meta.stage,meta.page??null,meta.iteration??1,attempt,ctx.provider.name,meta.model,PROMPT_VERSION,meta.system??'',meta.user,JSON.stringify(meta.parameters),round(meta.estimate)])).rows[0].id as string;
      });
      try{
        const result=await invoke(),usage=result.usageReported||!meta.fallback?result.usage:meta.fallback;
        const cost=costUsd(price(meta.model),usage),basis=result.usageReported?'reported':'estimated';
        await settle(attemptId,{status:'succeeded',usage,cost,basis,requestId:result.requestId,latency:result.latencyMs,response:describe(result)});
        recordCall(meta,'succeeded',cost,basis,usage,result.latencyMs);
        return {result,attemptId};
      }catch(error){
        const known=error instanceof ProviderError?error:null;
        // Uncertain calls may have been billed: keep their reservation as the estimated cost.
        await settle(attemptId,{status:known?.uncertain?'uncertain':'failed',cost:known?.uncertain?round(meta.estimate):0,basis:known?.uncertain?'estimated':'none',requestId:known?.requestId??null,error:known?known.message:'Unexpected error while calling the provider.'});
        recordCall(meta,known?.uncertain?'uncertain':'failed',known?.uncertain?round(meta.estimate):0,'estimated');
        log.warn('ai.request_failed',{stage:meta.stage,model:meta.model,retryable:known?.retryable??false,uncertain:known?.uncertain??false,provider_status:known?.status,provider_request:known?.requestId??undefined,attempt});
        if(known?.retryable&&attempt<MAX_TRIES){await sleep(500*2**attempt);continue;}
        throw new Stop('failed',`${meta.stage.replace('_',' ')} failed: ${known?.message??'unexpected error'}`);
      }
    }
  }
  async function settle(attemptId:string,outcome:{status:string;usage?:Usage;cost:number;basis:string;requestId:string|null;latency?:number;response?:unknown;error?:string}){
    const u=outcome.usage;
    await as(async client=>{
      await client.query(`UPDATE generation_attempt SET status=$2,cost_usd=$3,cost_basis=$4,provider_request_id=$5,latency_ms=$6,response=$7,error=$8,settled_at=now(),
        text_input_tokens=$9,cached_input_tokens=$10,image_input_tokens=$11,output_tokens=$12,image_output_tokens=$13,reasoning_tokens=$14 WHERE id=$1`,
        [attemptId,outcome.status,outcome.cost,outcome.basis,outcome.requestId,outcome.latency??null,outcome.response===undefined?null:JSON.stringify(outcome.response),(outcome.error??'').slice(0,1000),u?.textIn??0,u?.cachedIn??0,u?.imageIn??0,u?.textOut??0,u?.imageOut??0,u?.reasoning??0]);
      await client.query('UPDATE generation_request SET total_cost_usd=(SELECT coalesce(sum(cost_usd),0) FROM generation_attempt WHERE request_id=$1) WHERE id=$1',[id]);
    });
  }
  const moderate=async(stage:Stage,content:{text?:string;image?:Buffer},meta:{page?:number;iteration?:number}={})=>{
    const {result}=await call({stage,...meta,model:ctx.config.models.moderation,user:content.text??`[page image ${meta.page}]`,parameters:{kind:content.image?'image':'text'},estimate:0},
      ()=>ctx.provider.moderate(ctx.config.models.moderation,content),r=>({flagged:r.flagged,categories:r.categories}));
    // The creator's words get context; everything generated from them is held to the strict check.
    if(result.flagged&&(stage!=='input_moderation'||requestBlocked(result.categories))) throw new Stop('blocked',`Moderation flagged the ${stage==='input_moderation'?'request':stage==='details_moderation'?'lesson details':stage==='outline_moderation'?'learning path plan':meta.page?`page ${meta.page} image`:'cover image'}: ${result.categories.join(', ')||'unsafe content'}.`);
  };

  const topicOf=async(topicId:string)=>{const topic=(await as(client=>client.query('SELECT t.title,t.subject_id,s.name AS subject FROM topic t JOIN subject s ON s.id=t.subject_id WHERE t.id=$1',[topicId]))).rows[0];if(!topic) throw new Stop('failed','The chosen topic no longer exists.');return topic as {title:string;subject_id:string;subject:string};};
  // A learning path: one call plans the lessons, then a private draft path holds them as planned lessons.
  async function planPath(input:PathGenerationInput){
    if(!checkpoint.outline){
      const topic=await topicOf(input.topicId),user=pathUser(input,topic),model=ctx.config.models.text,maxOutputTokens=12000;
      const {result}=await call({stage:'path_outline',model,system:pathSystem(input.safetyRules,input.rules),user,parameters:{schema:'path_outline',maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),pathSystem(input.safetyRules,input.rules)+user,maxOutputTokens)},
        ()=>ctx.provider.structured<PathOutput>({model,system:pathSystem(input.safetyRules,input.rules),user,schemaName:'path_outline',schema:PATH_SCHEMA,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
      if(result.refusal) throw new Stop('blocked',`The model declined to plan this path: ${result.refusal}`);
      if(!result.output?.safety?.appropriate) throw new Stop('blocked',`The model judged this path unsuitable: ${result.output?.safety?.concerns?.join('; ')||'no reason given'}.`);
      let outline:Outline;
      try{outline=normaliseOutline(result.output,input);}catch(error){throw new Stop('failed',error instanceof OutlineError?error.message:'The learning path plan could not be read.');}
      await moderate('outline_moderation',{text:outlineText(outline)});
      checkpoint.outline=outline;await save();
    }
    const outline=checkpoint.outline!;
    if(!checkpoint.pathRevisionId){
      const topic=await topicOf(input.topicId);
      checkpoint.pathRevisionId=(await createPlannedPath(pool,owner,{subjectId:topic.subject_id,topicId:input.topicId,ageMin:input.ageMin,ageMax:input.ageMax},outline)).revisionId;await save();
    }
    // The cover is drawn last. A path is still useful without one, so a problem with the picture is noted, not fatal.
    if(!checkpoint.coverAssetId&&checkpoint.coverProblem===undefined){
      const topic=await topicOf(input.topicId);
      const brief=fillPrompt(input.coverTemplate??defaultCoverTemplate,{title:outline.path.title,subject:topic.subject,topic:topic.title,ageMin:String(input.ageMin),ageMax:String(input.ageMax),summary:outline.path.description,goal:outline.path.goal,lessons:outline.lessons.map(lesson=>lesson.title).join('; '),prompt:input.goal||noDetails});
      try{checkpoint.coverAssetId=await drawCover(brief,input.safetyRules);}
      catch(error){if(!(error instanceof Stop)||error.status==='paused')throw error;checkpoint.coverProblem=error.message;}
      await save();
    }
    if(checkpoint.coverAssetId) await setPathCover(pool,owner,checkpoint.pathRevisionId!,checkpoint.coverAssetId);
    const n=outline.lessons.length,outcome=`Path draft ready with ${n} planned lesson${n>1?'s':''}${outline.notes.length?`; ${outline.notes.length} detail${outline.notes.length>1?'s':''} outside the length guide`:''}. ${checkpoint.coverProblem?`The cover could not be drawn (${checkpoint.coverProblem.replace(/\.$/,'')}); make one from the path. `:''}Generate each lesson from the path.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',path_revision_id=$2,outcome=$3,completed_at=now(),locked_until=null WHERE id=$1",[id,checkpoint.pathRevisionId,outcome]));
  }

  // One landscape picture with no words, checked like a page, then kept as an image the path can use.
  async function drawCover(brief:string,safety?:string){
    const prompt=coverPrompt(brief,safety),model=ctx.config.models.image,quality=ctx.config.imageQuality,size='1536x1024' as const;
    const {result,attemptId}=await call({stage:'cover_image',model,user:prompt,parameters:{size,quality,outputFormat:'png'},estimate:estimateImage(price(model),prompt,quality),fallback:assumedImageUsage(prompt,quality)},
      ()=>ctx.provider.image({model,prompt,size,quality}),r=>({bytes:r.bytes.length,contentType:r.contentType}));
    await moderate('image_moderation',{image:result.bytes});
    const asset=await ingestImage(pool,ctx.store,owner,result.bytes,{contentType:'image/png',name:'ai-path-cover.png',origin:'ai',rights:`Generated by ${model} (${ctx.provider.name}) for the Rootnest AI pilot, request ${id}.`,licence:'AI-generated for Rootnest; editorial review required'});
    await as(client=>client.query('UPDATE generation_attempt SET asset_id=$2 WHERE id=$1',[attemptId,asset.id]));
    return asset.id;
  }
  // A new cover for a path an admin asked for: it replaces the old one straight away.
  async function newCover(input:PathCoverInput){
    if(!checkpoint.coverAssetId){checkpoint.coverAssetId=await drawCover(input.brief??'',input.safetyRules);await save();}
    await setPathCover(pool,owner,input.pathRevisionId,checkpoint.coverAssetId);
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',path_revision_id=$2,outcome=$3,completed_at=now(),locked_until=null WHERE id=$1",[id,input.pathRevisionId,'New cover ready. It is on the path now.']));
  }

  // A lesson from uploaded pages: check each page, write every detail from them (filing it too), then a private draft.
  async function fromPages(input:UploadGenerationInput){
    const imageOf=async(assetId:string)=>{const stored=await getAuthorisedAsset(pool,owner,assetId,'original');return sharp(await ctx.store.get(stored.key)).png().toBuffer();};
    if(!checkpoint.pagesChecked){
      for(const [index,assetId] of input.assetIds.entries()) await moderate('image_moderation',{image:await imageOf(assetId)},{page:index+1});
      checkpoint.pagesChecked=true;await save();
    }
    if(!checkpoint.details){
      const rows=(await as(client=>client.query(`SELECT s.id,s.name,coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title) ORDER BY t.title) FILTER (WHERE t.id IS NOT NULL),'[]') AS topics FROM subject s LEFT JOIN topic t ON t.subject_id=s.id GROUP BY s.id,s.name ORDER BY s.name`))).rows as UploadSubject[];
      const images=await Promise.all(input.assetIds.map(imageOf)),user=uploadUser(input,rows.map(row=>({id:row.id,name:row.name,topics:row.topics.map(topic=>topic.title)}))),model=ctx.config.models.text,maxOutputTokens=8000;
      const {result}=await call({stage:'lesson_details',model,system:uploadSystem(input.safetyRules,input.rules),user,parameters:{schema:'lesson_upload',maxOutputTokens,imageAssetIds:input.assetIds,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),uploadSystem(input.safetyRules,input.rules)+user,maxOutputTokens,1800*input.assetIds.length)},
        ()=>ctx.provider.structured<UploadOutput>({model,system:uploadSystem(input.safetyRules,input.rules),user,schemaName:'lesson_upload',schema:UPLOAD_SCHEMA,images,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
      if(result.refusal) throw new Stop('blocked',`The model declined to describe these pages: ${result.refusal}`);
      if(!result.output?.safety?.appropriate) throw new Stop('blocked',`The model judged the pages unsuitable: ${result.output?.safety?.concerns?.join('; ')||'no reason given'}.`);
      let filed:ReturnType<typeof normaliseUpload>;
      try{filed=normaliseUpload(result.output,input,rows);}catch(error){throw new Stop('failed',error instanceof DetailsError?error.message:'The lesson details could not be read.');}
      await moderate('details_moderation',{text:[filed.newTopic??'',detailsText(filed.details)].join('\n')});
      const details=filed.details;
      if(filed.newTopic) details.lesson.topicId=await as(client=>ensureTopic(client,filed.subjectId,filed.newTopic!));
      checkpoint.details=details;
      // The request now shows the subject, topic and ages the model chose, like the other kinds.
      await as(client=>client.query('UPDATE generation_request SET input=input||$2::jsonb WHERE id=$1',[id,JSON.stringify({topicId:details.lesson.topicId,ageMin:details.lesson.ageMin,ageMax:details.lesson.ageMax})]));
      await save();
    }
    const details=checkpoint.details!;
    if(!checkpoint.revisionId){
      checkpoint.revisionId=(await createLesson(pool,owner,{...details.lesson,pages:input.assetIds.map((assetId,index)=>({assetId,alt:details.alts[index]}))},'ai')).revisionId;await save();
    }
    const n=input.assetIds.length,outcome=`Draft ready from ${n} uploaded page${n>1?'s':''}${details.notes.length?`; ${details.notes.length} detail${details.notes.length>1?'s':''} outside the length guide`:''}. Check the subject, topic, ages and text, then submit it for review.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',revision_id=$2,outcome=$3,completed_at=now(),locked_until=null WHERE id=$1",[id,checkpoint.revisionId,outcome]));
  }

  // A redraw of one page from the admin's change request: edit the current image, check it, then store it.
  // The admin decides in Lesson Studio whether to use it, so the lesson itself is not changed here.
  async function redraw(input:PageEditInput){
    const pages=checkpoint.pages??=[{iteration:1,assetId:null,status:'pending'}],state=pages[0],number=input.page;
    if(!state.assetId){
      const source=await getAuthorisedAsset(pool,owner,input.assetId,'original').catch(()=>{throw new Stop('failed','The page image to redraw could not be found.');});
      const image=await sharp(await ctx.store.get(source.key)).png().toBuffer();
      const prompt=editPrompt(input),model=ctx.config.models.image,quality=ctx.config.imageQuality,size=input.orientation==='landscape'?'1536x1024' as const:'1024x1536' as const;
      const {result,attemptId}=await call({stage:'page_edit',page:number,model,user:prompt,parameters:{size,quality,outputFormat:'png',sourceAssetId:input.assetId},estimate:estimateEdit(price(model),prompt,quality),fallback:{...assumedImageUsage(prompt,quality),imageIn:EDIT_INPUT_ESTIMATE}},
        ()=>ctx.provider.editImage({model,prompt,size,quality,image}),r=>({bytes:r.bytes.length,contentType:r.contentType}));
      await moderate('image_moderation',{image:result.bytes},{page:number});
      const asset=await ingestImage(pool,ctx.store,owner,result.bytes,{contentType:'image/png',name:`ai-page-${number}-redraw.png`,origin:'ai',rights:`Edited by ${model} (${ctx.provider.name}) from an earlier page for the Rootnest AI pilot, request ${id}.`,licence:'AI-generated for Rootnest; editorial review required'});
      await as(client=>client.query('UPDATE generation_attempt SET asset_id=$2 WHERE id=$1',[attemptId,asset.id]));
      state.assetId=asset.id;state.status='drawn';await save();
    }
    const outcome=`New page ${number} ready. Compare it in Lesson Studio and choose whether to use it.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',outcome=$2,completed_at=now(),locked_until=null WHERE id=$1",[id,outcome]));
  }
  // New lesson details from the lesson's current pages. The lesson's own topic, ages, difficulty and type are kept.
  async function refreshDetails(input:DetailsRefreshInput){
    if(!checkpoint.details){
      const lesson:GenerationInput={topicId:input.topicId,ageMin:input.ageMin,ageMax:input.ageMax,pageCount:input.pageCount,goal:input.goal,activityStyle:input.activityStyle,notes:'',difficulty:input.difficulty,detailsBrief:input.detailsBrief};
      const topic=await topicOf(input.topicId);
      const images=await Promise.all(input.assetIds.map(async assetId=>{const stored=await getAuthorisedAsset(pool,owner,assetId,'original');return sharp(await ctx.store.get(stored.key)).png().toBuffer();}));
      const user=detailsUser(lesson,topic),model=ctx.config.models.text,maxOutputTokens=8000;
      const {result}=await call({stage:'lesson_details',model,system:detailsSystem(input.safetyRules,input.rules),user,parameters:{schema:'lesson_details',maxOutputTokens,imageAssetIds:input.assetIds,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),detailsSystem(input.safetyRules,input.rules)+user,maxOutputTokens,1800*images.length)},
        ()=>ctx.provider.structured<DetailsOutput>({model,system:detailsSystem(input.safetyRules,input.rules),user,schemaName:'lesson_details',schema:DETAILS_SCHEMA,images,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
      if(result.refusal) throw new Stop('blocked',`The model declined to describe this lesson: ${result.refusal}`);
      if(!result.output?.safety?.appropriate) throw new Stop('blocked',`The model judged the pages unsuitable: ${result.output?.safety?.concerns?.join('; ')||'no reason given'}.`);
      let details:Details;
      try{details=normaliseDetails(result.output,lesson);}catch(error){throw new Stop('failed',error instanceof DetailsError?error.message:'The lesson details could not be read.');}
      await moderate('details_moderation',{text:detailsText(details)});
      checkpoint.details=details;await save();
    }
    const notes=checkpoint.details!.notes.length,outcome=`New lesson details ready${notes?`; ${notes} detail${notes>1?'s':''} outside the length guide`:''}. Check them in Lesson Studio and choose whether to use them.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',outcome=$2,completed_at=now(),locked_until=null WHERE id=$1",[id,outcome]));
  }

  try{
    // 1. Input check.
    if(!checkpoint.inputChecked){
      // Uploaded pages may come with no notes; then there are no words of the creator's to check.
      if(input.kind==='upload'||input.kind==='details_refresh'||input.kind==='path_cover'){if(input.goal) await moderate('input_moderation',{text:input.goal});}
      else if(input.kind==='page_edit') await moderate('input_moderation',{text:input.goal});
      else await moderate('input_moderation',{text:[input.goal,input.notes,...(input.kind==='path'?[]:[input.pageOne,input.pageTwo?.idea])].filter(Boolean).join('\n')||input.brief||''});
      checkpoint.inputChecked=true;await save();
    }
    if(input.kind==='path'){await planPath(input);return;}
    if(input.kind==='upload'){await fromPages(input);return;}
    if(input.kind==='page_edit'){await redraw(input);return;}
    if(input.kind==='details_refresh'){await refreshDetails(input);return;}
    if(input.kind==='path_cover'){await newCover(input);return;}
    // 2–3. Each page, drawn once from the creator's request: generate, moderate, store. The admin checks the draft.
    const pages=checkpoint.pages??=Array.from({length:pagesFor(input)},()=>({iteration:1,assetId:null,status:'pending' as const}));
    const imageOf=async(state:PageState)=>{const stored=await getAuthorisedAsset(pool,owner,state.assetId!,'original');return sharp(await ctx.store.get(stored.key)).png().toBuffer();};
    for(const [index,state] of pages.entries()){
      const number=index+1,orientation=input.orientation??'portrait';
      // Page 2 is drawn with the finished page 1, so it practises what page 1 actually shows.
      const pageOne=number>1&&pages[0].assetId?pages[0]:null;
      if(state.status==='pending'){
        if(!state.assetId){
          const prompt=imagePrompt(input,number,!!pageOne),model=ctx.config.models.image,quality=ctx.config.imageQuality;
          const size=orientation==='landscape'?'1536x1024' as const:'1024x1536' as const;
          const reference=pageOne?await imageOf(pageOne):null;
          const {result,attemptId}=await call({stage:'page_image',page:number,iteration:state.iteration,model,user:prompt,parameters:{size,quality,outputFormat:'png',...(pageOne?{referenceAssetId:pageOne.assetId}:{})},estimate:(reference?estimateEdit:estimateImage)(price(model),prompt,quality),fallback:reference?{...assumedImageUsage(prompt,quality),imageIn:EDIT_INPUT_ESTIMATE}:assumedImageUsage(prompt,quality)},
            ()=>reference?ctx.provider.editImage({model,prompt,size,quality,image:reference}):ctx.provider.image({model,prompt,size,quality}),r=>({bytes:r.bytes.length,contentType:r.contentType}));
          await moderate('image_moderation',{image:result.bytes},{page:number,iteration:state.iteration});
          const asset=await ingestImage(pool,ctx.store,owner,result.bytes,{contentType:'image/png',name:`ai-page-${number}-v${state.iteration}.png`,origin:'ai',rights:`Generated by ${model} (${ctx.provider.name}) for the Rootnest AI pilot, request ${id}.`,licence:'AI-generated for Rootnest; editorial review required'});
          await as(client=>client.query('UPDATE generation_attempt SET asset_id=$2 WHERE id=$1',[attemptId,asset.id]));
          state.assetId=asset.id;
        }
        state.status='drawn';await save();
      }
    }
    // 4. Lesson details, written from the finished pages, then moderated.
    if(!checkpoint.details){
      const topic=await topicOf(input.topicId);
      const images=await Promise.all(pages.map(imageOf)),user=detailsUser(input,topic),model=ctx.config.models.text,maxOutputTokens=8000;
      const {result}=await call({stage:'lesson_details',model,system:detailsSystem(input.safetyRules,input.rules),user,parameters:{schema:'lesson_details',maxOutputTokens,imageAssetIds:pages.map(state=>state.assetId),reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),detailsSystem(input.safetyRules,input.rules)+user,maxOutputTokens,1800*pages.length)},
        ()=>ctx.provider.structured<DetailsOutput>({model,system:detailsSystem(input.safetyRules,input.rules),user,schemaName:'lesson_details',schema:DETAILS_SCHEMA,images,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
      if(result.refusal) throw new Stop('blocked',`The model declined to describe this lesson: ${result.refusal}`);
      if(!result.output?.safety?.appropriate) throw new Stop('blocked',`The model judged the pages unsuitable: ${result.output?.safety?.concerns?.join('; ')||'no reason given'}.`);
      let details:Details;
      try{details=normaliseDetails(result.output,input);}catch(error){throw new Stop('failed',error instanceof DetailsError?error.message:'The lesson details could not be read.');}
      await moderate('details_moderation',{text:detailsText(details)});
      checkpoint.details=details;await save();
    }
    const details=checkpoint.details!;
    // 5. Private AI draft for editorial review.
    if(!checkpoint.revisionId){
      const draft=await createLesson(pool,owner,{...details.lesson,pages:pages.map((state,index)=>({assetId:state.assetId,alt:details.alts[index]}))},'ai');
      checkpoint.revisionId=draft.revisionId;await save();
    }
    const outcome=`Draft ready. ${pages.length} page${pages.length>1?'s':''}${details.notes.length?`; ${details.notes.length} detail${details.notes.length>1?'s':''} outside the length guide`:''}. Check each page, then submit it for editorial review.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',revision_id=$2,outcome=$3,completed_at=now(),locked_until=null WHERE id=$1",[id,checkpoint.revisionId,outcome]));
  }catch(error){
    const stop=error instanceof Stop?error:new Stop('failed','The pilot hit an unexpected error. The trace shows the last completed stage.');
    if(!(error instanceof Stop)) log.error('ai.request_failed',error,{stage:'unexpected'});
    await as(client=>client.query(`UPDATE generation_request SET status=$2,outcome=$3,completed_at=CASE WHEN $2 IN ('blocked','failed') THEN now() END,locked_until=null WHERE id=$1`,[id,stop.status,stop.message.slice(0,2000)]));
  }
}
