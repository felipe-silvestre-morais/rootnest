import sharp from 'sharp';
import type {Pool,PoolClient} from 'pg';
import type {AiConfig} from '@/config/ai';
import type {GenerationInput} from '@/features/ai/input';
import {withContentActor} from '../db/content-context';
import {createLesson} from '../authoring/service';
import {ingestImage,getAuthorisedAsset} from '../media/service';
import type {ObjectStore} from '../media/store';
import {costUsd,estimateImage,estimateText,assumedImageUsage,round,type Usage} from './pricing';
import {ProviderError,type AiProvider,type Trace} from './provider';
import {PLANNER_SYSTEM,PLAN_SCHEMA,PROMPT_VERSION,REVIEWER_SYSTEM,REVIEW_SCHEMA,imagePrompt,plannerUser,reviewerUser,type PlanOutput,type Review} from './prompts';
import {normalisePlan,planText,PlanError,type Plan} from './plan';

export type PipelineContext={pool:Pool;store:ObjectStore;provider:AiProvider;config:AiConfig};
export type PageState={iteration:number;assetId:string|null;feedback:string;reviews:Review[];status:'pending'|'passed'|'issues'};
export type Checkpoint={inputChecked?:boolean;plan?:Plan;pages?:PageState[];revisionId?:string};
type Stage='input_moderation'|'plan'|'plan_moderation'|'page_image'|'image_moderation'|'image_review';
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
  const input=request.input as GenerationInput,checkpoint=request.checkpoint as Checkpoint;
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
    if(result.flagged) throw new Stop('blocked',`Moderation flagged the ${stage==='input_moderation'?'request':stage==='plan_moderation'?'lesson plan':`page ${meta.page} image`}: ${result.categories.join(', ')||'unsafe content'}.`);
  };

  try{
    // 1. Input check.
    if(!checkpoint.inputChecked){
      await moderate('input_moderation',{text:[input.goal,input.notes].filter(Boolean).join('\n')});
      checkpoint.inputChecked=true;await save();
    }
    // 2. Enriched lesson plan: metadata, answers and a full prompt per page.
    if(!checkpoint.plan){
      const topic=(await as(client=>client.query('SELECT t.title,s.name AS subject FROM topic t JOIN subject s ON s.id=t.subject_id WHERE t.id=$1',[input.topicId]))).rows[0];
      if(!topic) throw new Stop('failed','The chosen topic no longer exists.');
      const user=plannerUser(input,topic),model=ctx.config.models.text,maxOutputTokens=8000;
      const {result}=await call({stage:'plan',model,system:PLANNER_SYSTEM,user,parameters:{schema:'lesson_plan',maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),PLANNER_SYSTEM+user,maxOutputTokens)},
        ()=>ctx.provider.structured<PlanOutput>({model,system:PLANNER_SYSTEM,user,schemaName:'lesson_plan',schema:PLAN_SCHEMA,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
      if(result.refusal) throw new Stop('blocked',`The model declined to plan this lesson: ${result.refusal}`);
      if(!result.output?.safety?.appropriate) throw new Stop('blocked',`The model judged the request unsuitable: ${result.output?.safety?.concerns?.join('; ')||'no reason given'}.`);
      let plan:Plan;
      try{plan=normalisePlan(result.output,input);}catch(error){throw new Stop('failed',error instanceof PlanError?error.message:'The lesson plan could not be read.');}
      await moderate('plan_moderation',{text:planText(plan)});
      checkpoint.plan=plan;checkpoint.pages=plan.pages.map(()=>({iteration:1,assetId:null,feedback:'',reviews:[],status:'pending'}));await save();
    }
    const plan=checkpoint.plan,pages=checkpoint.pages!;
    // 3–4. Each page: generate, moderate, store, then an independent review with bounded regeneration.
    for(const [index,state] of pages.entries()){
      const page=plan.pages[index],number=index+1;
      while(state.status==='pending'){
        if(!state.assetId){
          const prompt=imagePrompt(page,plan.lesson,number,pages.length,state.feedback),model=ctx.config.models.image,quality=ctx.config.imageQuality;
          const size=page.orientation==='landscape'?'1536x1024' as const:'1024x1536' as const;
          const {result,attemptId}=await call({stage:'page_image',page:number,iteration:state.iteration,model,user:prompt,parameters:{size,quality,outputFormat:'png'},estimate:estimateImage(price(model),prompt,quality),fallback:assumedImageUsage(prompt,quality)},
            ()=>ctx.provider.image({model,prompt,size,quality}),r=>({bytes:r.bytes.length,contentType:r.contentType}));
          await moderate('image_moderation',{image:result.bytes},{page:number,iteration:state.iteration});
          const asset=await ingestImage(pool,ctx.store,owner,result.bytes,{contentType:'image/png',name:`ai-page-${number}-v${state.iteration}.png`,origin:'ai',rights:`Generated by ${model} (${ctx.provider.name}) for the Rootnest AI pilot, request ${id}.`,licence:'AI-generated for Rootnest; editorial review required'});
          await as(client=>client.query('UPDATE generation_attempt SET asset_id=$2 WHERE id=$1',[attemptId,asset.id]));
          state.assetId=asset.id;await save();
        }
        const stored=await getAuthorisedAsset(pool,owner,state.assetId,'original');
        const image=await sharp(await ctx.store.get(stored.key)).png().toBuffer();
        const user=reviewerUser(page,{...plan.lesson,title:plan.lesson.title},number,state.iteration),model=ctx.config.models.review,maxOutputTokens=3000;
        const {result}=await call({stage:'image_review',page:number,iteration:state.iteration,model,system:REVIEWER_SYSTEM,user,parameters:{schema:'page_review',maxOutputTokens,imageAssetId:state.assetId,reasoningEffort:ctx.config.reasoningEffort},estimate:estimateText(price(model),REVIEWER_SYSTEM+user,maxOutputTokens,1800)},
          ()=>ctx.provider.structured<Review>({model,system:REVIEWER_SYSTEM,user,schemaName:'page_review',schema:REVIEW_SCHEMA,image,maxOutputTokens,reasoningEffort:ctx.config.reasoningEffort}),r=>r.refusal?{refusal:r.refusal}:r.output);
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
    // 5. Private AI draft for editorial review.
    if(!checkpoint.revisionId){
      const draft=await createLesson(pool,owner,{...plan.lesson,pages:pages.map((state,index)=>({assetId:state.assetId,alt:plan.pages[index].alt}))},'ai');
      checkpoint.revisionId=draft.revisionId;await save();
    }
    const flagged=pages.map((state,index)=>state.status==='issues'?index+1:0).filter(Boolean),regenerated=pages.filter(state=>state.iteration>1).length;
    const outcome=`Draft ready. ${pages.length} page${pages.length>1?'s':''}${regenerated?`, ${regenerated} regenerated after review`:''}${flagged.length?`; reviewer issues remain on page ${flagged.join(' and ')}`:'; reviewer passed every page'}. Editorial review required.`;
    await as(client=>client.query("UPDATE generation_request SET status='ready_for_review',revision_id=$2,outcome=$3,completed_at=now(),locked_until=null WHERE id=$1",[id,checkpoint.revisionId,outcome]));
  }catch(error){
    const stop=error instanceof Stop?error:new Stop('failed','The pilot hit an unexpected error. The trace shows the last completed stage.');
    if(!(error instanceof Stop)) console.error('An AI pilot request failed unexpectedly. Prompt details were not logged.');
    await as(client=>client.query(`UPDATE generation_request SET status=$2,outcome=$3,completed_at=CASE WHEN $2 IN ('blocked','failed') THEN now() END,locked_until=null WHERE id=$1`,[id,stop.status,stop.message.slice(0,2000)]));
  }
}
