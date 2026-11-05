import sharp from 'sharp';
import type {Pool,PoolClient} from 'pg';
import type {AiConfig} from '@/config/ai';
import type {DetailsRefreshInput,GenerationInput,PageEditInput,PathGenerationInput,UploadGenerationInput} from '@/features/ai/input';
import {requestBlocked} from '@/features/ai/sanitize';
import {withContentActor} from '../db/content-context';
import {createLesson} from '../authoring/service';
import {createPlannedPath} from '../paths/service';
import {ensureTopic} from '../subjects/service';
import {ingestImage,getAuthorisedAsset} from '../media/service';
import type {ObjectStore} from '../media/store';
import {costUsd,estimateEdit,estimateImage,estimateText,assumedImageUsage,round,EDIT_INPUT_ESTIMATE,type Usage} from './pricing';
import {ProviderError,type AiProvider,type Trace} from './provider';
import {DETAILS_SCHEMA,DETAILS_SYSTEM,PATH_SCHEMA,PATH_SYSTEM,PROMPT_VERSION,REVIEWER_SYSTEM,REVIEW_SCHEMA,UPLOAD_SCHEMA,UPLOAD_SYSTEM,detailsUser,editPrompt,editReviewerUser,imagePrompt,pagesFor,pathUser,reviewerUser,uploadUser,type DetailsOutput,type PathOutput,type Review,type UploadOutput} from './prompts';
import {detailsText,normaliseDetails,normaliseUpload,DetailsError,type Details,type UploadSubject} from './details';
import {normaliseOutline,outlineText,OutlineError,type Outline} from './outline';

export type PipelineContext={pool:Pool;store:ObjectStore;provider:AiProvider;config:AiConfig};
export type PageState={iteration:number;assetId:string|null;feedback:string;reviews:Review[];status:'pending'|'passed'|'issues'};
// plan is kept only on requests made before the pages were drawn first.
export type LegacyPlan={lesson:Details['lesson'];pages:{alt:string}[];factChecks:Details['factChecks']};
// A path request keeps its outline and the draft path it made instead of pages and details.
export type Checkpoint={inputChecked?:boolean;pagesChecked?:boolean;plan?:LegacyPlan;pages?:PageState[];details?:Details;revisionId?:string;outline?:Outline;pathRevisionId?:string};
type Stage='input_moderation'|'page_edit'|'page_image'|'image_moderation'|'image_review'|'lesson_details'|'details_moderation'|'path_outline'|'outline_moderation';
type CallMeta={stage:Stage;page?:number;iteration?:number;model:string;system?:string;user:string;parameters:object;estimate:number;fallback?:Usage};

// Ends a request with a recorded status; anything else becomes a generic failure.
export class Stop extends Error{constructor(public status:'blocked'|'budget_stopped'|'paused'|'failed',message:string){super(message);}}
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const MAX_TRIES=3;

export async function processRequest(ctx:PipelineContext,id:string,owner:string){
  const {pool}=ctx;
  function as<T>(run:(client:PoolClient)=>Promise<T>){return withContentActor(pool,owner,run);}
  const request=(await as(client=>client.query('SELECT input,checkpoint FROM generation_request WHERE id=$1',[id]))).rows[0];
  if(!request) return;
  // A call left unsettled by a stopped worker may have been billed: keep its estimate for reconciliation.
  await as(client=>client.query("UPDATE generation_attempt SET status='uncertain',cost_usd=estimated_usd,cost_basis='estimated',error='The worker stopped before this call settled. Reconcile with the provider dashboard.',settled_at=now() WHERE request_id=$1 AND status='started'",[id]));
  const input=request.input as GenerationInput|PathGenerationInput|UploadGenerationInput|PageEditInput|DetailsRefreshInput,checkpoint=request.checkpoint as Checkpoint;
  const save=()=>as(client=>client.query('UPDATE generation_request SET checkpoint=$2,locked_until=now()+interval \'15 minutes\' WHERE id=$1',[id,JSON.stringify(checkpoint)]));
  const price=(model:string)=>ctx.config.prices[model];

  // Reserve worst-case cost under a global lock, call, then settle to reported usage.
  async function call<T extends Trace>(meta:CallMeta,invoke:()=>Promise<T>,describe:(result:T)=>unknown):Promise<{result:T;attemptId:string}>{
    for(let attempt=1;;attempt++){
      const attemptId=await as(async client=>{
        await client.query("SELECT pg_advisory_xact_lock(hashtext('rootnest-ai-spend'))");
        if(!ctx.config.enabled||(await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new Stop('paused','The AI pilot is paused. Resume it to continue this request.');
        const spend=(await client.query(`SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)) FILTER (WHERE created_at>=date_trunc('month',now())),0) AS month,
          coalesce(sum(coalesce(cost_usd,estimated_usd)) FILTER (WHERE request_id=$2),0) AS request FROM generation_attempt WHERE provider=$1`,[ctx.provider.name,id])).rows[0];
        if(Number(spend.month)+meta.estimate>ctx.config.monthlyBudgetUsd) throw new Stop('budget_stopped',`Stopped before ${meta.stage}: this month's AI budget of $${ctx.config.monthlyBudgetUsd} would be exceeded.`);
        if(Number(spend.request)+meta.estimate>ctx.config.requestMaxUsd) throw new Stop('budget_stopped',`Stopped before ${meta.stage}: this request would exceed its $${ctx.config.requestMaxUsd} limit.`);
        await client.query("UPDATE generation_request SET locked_until=now()+interval '15 minutes' WHERE id=$1",[id]);
        return (await client.query(`INSERT INTO generation_attempt(request_id,stage,page_number,iteration,try_number,provider,model,prompt_version,system_prompt,user_prompt,parameters,estimated_usd)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,[id,meta.stage,meta.page??null,meta.iteration??1,attempt,ctx.provider.name,meta.model,PROMPT_VERSION,meta.system??'',meta.user,JSON.stringify(meta.parameters),round(meta.estimate)])).rows[0].id as string;
      });
      try{
        const result=await invoke(),usage=result.usageReported||!meta.fallback?result.usage:meta.fallback;
        await settle(attemptId,{status:'succeeded',usage,cost:costUsd(price(meta.model),usage),basis:result.usageReported?'reported':'estimated',requestId:result.requestId,latency:result.latencyMs,response:describe(result)});
        return {result,attemptId};
      }catch(error){
        const known=error instanceof ProviderError?error:null;
        // Uncertain calls may have been billed: keep their reservation as the estimated cost.
        await settle(attemptId,{status:known?.uncertain?'uncertain':'failed',cost:known?.uncertain?round(meta.estimate):0,basis:known?.uncertain?'estimated':'none',requestId:known?.requestId??null,error:known?known.message:'Unexpected error while calling the provider.'});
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
    if(result.flagged&&(stage!=='input_moderation'||requestBlocked(result.categories))) throw new Stop('blocked',`Moderation flagged the ${stage==='input_moderation'?'request':stage==='details_moderation'?'lesson details':stage==='outline_moderation'?'learning path plan':`page ${meta.page} image`}: ${result.categories.join(', ')||'unsafe content'}.`);
  };

  const topicOf=async(topicId:string)=>{const topic=(await as(client=>client.query('SELECT t.title,t.subject_id,s.name AS subject FROM topic t JOIN subject s ON s.id=t.subject_id WHERE t.id=$1',[topicId]))).rows[0];if(!topic) throw new Stop('failed','The chosen topic no longer exists.');return topic as {title:string;subject_id:string;subject:string};};
  // A learning path: one call plans the lessons, then a private draft path holds them as planned lessons.
  async function planPath(input:PathGenerationInput){
    if(!checkpoint.outline){
      const topic=await topicOf(input.topicId),user=pathUser(input,topic),model=ctx.config.models.text,maxOutputTokens=12000;
      const {result}=await call({stage:'path_outline',model,system:PATH_SYSTEM,user,parameters:{schema:'path_outline',maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),PATH_SYSTEM+user,maxOutputTokens)},
        ()=>ctx.provider.structured<PathOutput>({model,system:PATH_SYSTEM,user,schemaName:'path_outline',schema:PATH_SCHEMA,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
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
    const n=outline.lessons.length,outcome=`Path draft ready with ${n} planned lesson${n>1?'s':''}${outline.notes.length?`; ${outline.notes.length} detail${outline.notes.length>1?'s':''} outside the length guide`:''}. Generate each lesson from the path.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',path_revision_id=$2,outcome=$3,completed_at=now(),locked_until=null WHERE id=$1",[id,checkpoint.pathRevisionId,outcome]));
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
      const {result}=await call({stage:'lesson_details',model,system:UPLOAD_SYSTEM,user,parameters:{schema:'lesson_upload',maxOutputTokens,imageAssetIds:input.assetIds,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),UPLOAD_SYSTEM+user,maxOutputTokens,1800*input.assetIds.length)},
        ()=>ctx.provider.structured<UploadOutput>({model,system:UPLOAD_SYSTEM,user,schemaName:'lesson_upload',schema:UPLOAD_SCHEMA,images,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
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

  // A redraw of one page from the admin's change request: edit the current image, check it, store it, review it once.
  // The admin decides in Lesson Studio whether to use it, so the lesson itself is not changed here.
  async function redraw(input:PageEditInput){
    const pages=checkpoint.pages??=[{iteration:1,assetId:null,feedback:input.goal,reviews:[],status:'pending'}],state=pages[0],number=input.page;
    if(!state.assetId){
      const source=await getAuthorisedAsset(pool,owner,input.assetId,'original').catch(()=>{throw new Stop('failed','The page image to redraw could not be found.');});
      const image=await sharp(await ctx.store.get(source.key)).png().toBuffer();
      const prompt=editPrompt(input),model=ctx.config.models.image,quality=ctx.config.imageQuality,size=input.orientation==='landscape'?'1536x1024' as const:'1024x1536' as const;
      const {result,attemptId}=await call({stage:'page_edit',page:number,model,user:prompt,parameters:{size,quality,outputFormat:'png',sourceAssetId:input.assetId},estimate:estimateEdit(price(model),prompt,quality),fallback:{...assumedImageUsage(prompt,quality),imageIn:EDIT_INPUT_ESTIMATE}},
        ()=>ctx.provider.editImage({model,prompt,size,quality,image}),r=>({bytes:r.bytes.length,contentType:r.contentType}));
      await moderate('image_moderation',{image:result.bytes},{page:number});
      const asset=await ingestImage(pool,ctx.store,owner,result.bytes,{contentType:'image/png',name:`ai-page-${number}-redraw.png`,origin:'ai',rights:`Edited by ${model} (${ctx.provider.name}) from an earlier page for the Rootnest AI pilot, request ${id}.`,licence:'AI-generated for Rootnest; editorial review required'});
      await as(client=>client.query('UPDATE generation_attempt SET asset_id=$2 WHERE id=$1',[attemptId,asset.id]));
      state.assetId=asset.id;await save();
    }
    if(state.status==='pending'){
      const stored=await getAuthorisedAsset(pool,owner,state.assetId,'original'),image=await sharp(await ctx.store.get(stored.key)).png().toBuffer();
      const user=editReviewerUser(input),model=ctx.config.models.review,maxOutputTokens=3000;
      const {result}=await call({stage:'image_review',page:number,model,system:REVIEWER_SYSTEM,user,parameters:{schema:'page_review',maxOutputTokens,imageAssetId:state.assetId,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),REVIEWER_SYSTEM+user,maxOutputTokens,1800)},
        ()=>ctx.provider.structured<Review>({model,system:REVIEWER_SYSTEM,user,schemaName:'page_review',schema:REVIEW_SCHEMA,images:[image],maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
      const review:Review=result.output??{verdict:'revise',scores:{textFidelity:0,accuracy:0,safety:0,ageFit:0,printability:0},issues:[{category:'other',severity:'major',description:`The reviewer declined: ${result.refusal}`}],revisionInstructions:'',summary:'Review unavailable.'};
      state.reviews.push(review);state.status=review.verdict==='pass'?'passed':'issues';await save();
      if(review.verdict==='reject'&&review.issues.some(issue=>issue.category==='safety')) throw new Stop('blocked',`The reviewer rejected the new page ${number} for safety: ${review.summary}`);
    }
    const outcome=`New page ${number} ready. ${state.status==='passed'?'The reviewer passed it.':`The reviewer found issues: ${state.reviews.at(-1)?.summary??''}`} Compare it in Lesson Studio and choose whether to use it.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',outcome=$2,completed_at=now(),locked_until=null WHERE id=$1",[id,outcome]));
  }
  // New lesson details from the lesson's current pages. The lesson's own topic, ages, difficulty and type are kept.
  async function refreshDetails(input:DetailsRefreshInput){
    if(!checkpoint.details){
      const lesson:GenerationInput={topicId:input.topicId,ageMin:input.ageMin,ageMax:input.ageMax,pageCount:input.pageCount,goal:input.goal,activityStyle:input.activityStyle,notes:'',difficulty:input.difficulty,detailsBrief:input.detailsBrief};
      const topic=await topicOf(input.topicId);
      const images=await Promise.all(input.assetIds.map(async assetId=>{const stored=await getAuthorisedAsset(pool,owner,assetId,'original');return sharp(await ctx.store.get(stored.key)).png().toBuffer();}));
      const user=detailsUser(lesson,topic),model=ctx.config.models.text,maxOutputTokens=8000;
      const {result}=await call({stage:'lesson_details',model,system:DETAILS_SYSTEM,user,parameters:{schema:'lesson_details',maxOutputTokens,imageAssetIds:input.assetIds,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),DETAILS_SYSTEM+user,maxOutputTokens,1800*images.length)},
        ()=>ctx.provider.structured<DetailsOutput>({model,system:DETAILS_SYSTEM,user,schemaName:'lesson_details',schema:DETAILS_SCHEMA,images,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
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
      if(input.kind==='upload'||input.kind==='details_refresh'){if(input.goal) await moderate('input_moderation',{text:input.goal});}
      else if(input.kind==='page_edit') await moderate('input_moderation',{text:input.goal});
      else await moderate('input_moderation',{text:[input.goal,input.notes,...(input.kind==='path'?[]:[input.pageOne,input.pageTwo?.idea])].filter(Boolean).join('\n')||input.brief||''});
      checkpoint.inputChecked=true;await save();
    }
    if(input.kind==='path'){await planPath(input);return;}
    if(input.kind==='upload'){await fromPages(input);return;}
    if(input.kind==='page_edit'){await redraw(input);return;}
    if(input.kind==='details_refresh'){await refreshDetails(input);return;}
    // 2–3. Each page, drawn from the creator's request: generate, moderate, store, then an independent review with bounded regeneration.
    const pages=checkpoint.pages??=Array.from({length:pagesFor(input)},()=>({iteration:1,assetId:null,feedback:'',reviews:[],status:'pending' as const}));
    const imageOf=async(state:PageState)=>{const stored=await getAuthorisedAsset(pool,owner,state.assetId!,'original');return sharp(await ctx.store.get(stored.key)).png().toBuffer();};
    for(const [index,state] of pages.entries()){
      const number=index+1,orientation=input.orientation??'portrait';
      // Page 2 is drawn and reviewed with the finished page 1, so it practises what page 1 actually shows.
      const pageOne=number>1&&pages[0].assetId?pages[0]:null;
      while(state.status==='pending'){
        if(!state.assetId){
          const prompt=imagePrompt(input,number,state.feedback,!!pageOne),model=ctx.config.models.image,quality=ctx.config.imageQuality;
          const size=orientation==='landscape'?'1536x1024' as const:'1024x1536' as const;
          const reference=pageOne?await imageOf(pageOne):null;
          const {result,attemptId}=await call({stage:'page_image',page:number,iteration:state.iteration,model,user:prompt,parameters:{size,quality,outputFormat:'png',...(pageOne?{referenceAssetId:pageOne.assetId}:{})},estimate:(reference?estimateEdit:estimateImage)(price(model),prompt,quality),fallback:reference?{...assumedImageUsage(prompt,quality),imageIn:EDIT_INPUT_ESTIMATE}:assumedImageUsage(prompt,quality)},
            ()=>reference?ctx.provider.editImage({model,prompt,size,quality,image:reference}):ctx.provider.image({model,prompt,size,quality}),r=>({bytes:r.bytes.length,contentType:r.contentType}));
          await moderate('image_moderation',{image:result.bytes},{page:number,iteration:state.iteration});
          const asset=await ingestImage(pool,ctx.store,owner,result.bytes,{contentType:'image/png',name:`ai-page-${number}-v${state.iteration}.png`,origin:'ai',rights:`Generated by ${model} (${ctx.provider.name}) for the Rootnest AI pilot, request ${id}.`,licence:'AI-generated for Rootnest; editorial review required'});
          await as(client=>client.query('UPDATE generation_attempt SET asset_id=$2 WHERE id=$1',[attemptId,asset.id]));
          state.assetId=asset.id;await save();
        }
        const images=[await imageOf(state),...(pageOne?[await imageOf(pageOne)]:[])];
        const user=reviewerUser(input,number,state.iteration,!!pageOne),model=ctx.config.models.review,maxOutputTokens=3000;
        const {result}=await call({stage:'image_review',page:number,iteration:state.iteration,model,system:REVIEWER_SYSTEM,user,parameters:{schema:'page_review',maxOutputTokens,imageAssetId:state.assetId,...(pageOne?{referenceAssetId:pageOne.assetId}:{}),reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),REVIEWER_SYSTEM+user,maxOutputTokens,1800*images.length)},
          ()=>ctx.provider.structured<Review>({model,system:REVIEWER_SYSTEM,user,schemaName:'page_review',schema:REVIEW_SCHEMA,images,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
        const review:Review=result.output??{verdict:'revise',scores:{textFidelity:0,accuracy:0,safety:0,ageFit:0,printability:0},issues:[{category:'other',severity:'major',description:`The reviewer declined: ${result.refusal}`}],revisionInstructions:'',summary:'Review unavailable.'};
        state.reviews.push(review);
        if(review.verdict==='reject'&&review.issues.some(issue=>issue.category==='safety')) {await save();throw new Stop('blocked',`The reviewer rejected page ${number} for safety: ${review.summary}`);}
        if(review.verdict==='pass') state.status='passed';
        else if(review.verdict==='revise'&&state.iteration<=ctx.config.maxRegenerations&&review.revisionInstructions){
          state.iteration++;state.assetId=null;
          state.feedback=[review.revisionInstructions,...review.issues.map(issue=>`${issue.severity} ${issue.category}: ${issue.description}`)].join('\n').slice(0,1500);
        }else state.status='issues';
        await save();
      }
    }
    // 4. Lesson details, written from the finished pages, then moderated.
    if(!checkpoint.details){
      const topic=await topicOf(input.topicId);
      const images=await Promise.all(pages.map(imageOf)),user=detailsUser(input,topic),model=ctx.config.models.text,maxOutputTokens=8000;
      const {result}=await call({stage:'lesson_details',model,system:DETAILS_SYSTEM,user,parameters:{schema:'lesson_details',maxOutputTokens,imageAssetIds:pages.map(state=>state.assetId),reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),DETAILS_SYSTEM+user,maxOutputTokens,1800*pages.length)},
        ()=>ctx.provider.structured<DetailsOutput>({model,system:DETAILS_SYSTEM,user,schemaName:'lesson_details',schema:DETAILS_SCHEMA,images,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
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
    const flagged=pages.map((state,index)=>state.status==='issues'?index+1:0).filter(Boolean),regenerated=pages.filter(state=>state.iteration>1).length;
    const outcome=`Draft ready. ${pages.length} page${pages.length>1?'s':''}${regenerated?`, ${regenerated} regenerated after review`:''}${flagged.length?`; reviewer issues remain on page ${flagged.join(' and ')}`:'; reviewer passed every page'}${details.notes.length?`; ${details.notes.length} detail${details.notes.length>1?'s':''} outside the length guide`:''}. Editorial review required.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',revision_id=$2,outcome=$3,completed_at=now(),locked_until=null WHERE id=$1",[id,checkpoint.revisionId,outcome]));
  }catch(error){
    const stop=error instanceof Stop?error:new Stop('failed','The pilot hit an unexpected error. The trace shows the last completed stage.');
    if(!(error instanceof Stop)) console.error('An AI pilot request failed unexpectedly. Prompt details were not logged.');
    await as(client=>client.query(`UPDATE generation_request SET status=$2,outcome=$3,completed_at=CASE WHEN $2 IN ('blocked','failed') THEN now() END,locked_until=null WHERE id=$1`,[id,stop.status,stop.message.slice(0,2000)]));
  }
}
