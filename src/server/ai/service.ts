import type {Pool} from 'pg';
import type {AiConfig} from '@/config/ai';
import {ContentError} from '@/features/authoring/document';
import {validateGenerationInput} from '@/features/ai/input';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';
import {consumeLimit} from '../auth/rate-limit';
import {PROMPT_VERSION} from './prompts';

export async function createGenerationRequest(pool:Pool,actor:string,config:AiConfig,body:unknown){
  const input=validateGenerationInput(body);
  if(config.problem) throw new ContentError(config.problem,503);
  if(!config.enabled) throw new ContentError('The AI pilot is switched off. Set AI_PILOT_ENABLED=true to use it.',503);
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    if((await client.query('SELECT paused FROM ai_pilot_control')).rows[0]?.paused) throw new ContentError('The AI pilot is paused. Resume it before creating a lesson.',409);
    if(!(await client.query('SELECT FROM topic WHERE id=$1',[input.topicId])).rowCount) throw new ContentError('Choose a subject and topic.');
    const limit=await consumeLimit(pool,`ai-request:${actor}`,30,3600);
    if(!limit.allowed) throw new ContentError('Too many AI lessons were requested. Please try again later.',429);
    return (await client.query('INSERT INTO generation_request(owner_id,input,provider,prompt_version) VALUES($1,$2,$3,$4) RETURNING id',[actor,JSON.stringify(input),config.provider,PROMPT_VERSION])).rows[0] as {id:string};
  });
}

export async function pilotOverview(pool:Pool,actor:string,config:AiConfig){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const control=(await client.query('SELECT paused,updated_at FROM ai_pilot_control')).rows[0];
    const spend=(await client.query(`SELECT coalesce(sum(coalesce(cost_usd,estimated_usd)),0)::float AS month FROM generation_attempt WHERE provider=$1 AND created_at>=date_trunc('month',now())`,[config.provider])).rows[0];
    const stats=(await client.query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE status='ready_for_review')::int AS ready,count(*) FILTER (WHERE status='blocked')::int AS blocked,
      count(*) FILTER (WHERE status IN ('failed','budget_stopped'))::int AS failed,
      avg(total_cost_usd) FILTER (WHERE status='ready_for_review')::float AS avg_cost,
      avg(extract(epoch FROM completed_at-started_at)) FILTER (WHERE status='ready_for_review')::float AS avg_seconds,
      avg(evaluation_rating)::float AS avg_rating,count(*) FILTER (WHERE evaluation_usable)::int AS usable,count(evaluation_rating)::int AS evaluated
      FROM generation_request WHERE provider=$1`,[config.provider])).rows[0];
    // First-pass review rate: reviews at iteration 1 that passed.
    const reviews=(await client.query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE response->>'verdict'='pass')::int AS passed FROM generation_attempt
      WHERE provider=$1 AND stage='image_review' AND iteration=1 AND status='succeeded'`,[config.provider])).rows[0];
    const requests=(await client.query(`SELECT g.id,g.status,g.input,g.total_cost_usd::float AS cost,g.created_at,g.completed_at,g.revision_id,g.outcome,g.evaluation_rating,
      (SELECT r.title FROM lesson_revision r WHERE r.id=g.revision_id) AS title,(SELECT t.title FROM topic t WHERE t.id=(g.input->>'topicId')::uuid) AS topic
      FROM generation_request g ORDER BY g.created_at DESC LIMIT 50`)).rows;
    return {paused:!!control?.paused,monthSpend:Number(spend.month),stats,reviews,requests};
  });
}

export async function getGenerationRequest(pool:Pool,actor:string,id:string){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const request=(await client.query(`SELECT g.*,g.total_cost_usd::float AS cost,(SELECT t.title FROM topic t WHERE t.id=(g.input->>'topicId')::uuid) AS topic,
      (SELECT s.name FROM topic t JOIN subject s ON s.id=t.subject_id WHERE t.id=(g.input->>'topicId')::uuid) AS subject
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
      const columns=['id','status','provider','prompt_version','subject','topic','age_min','age_max','page_count','activity_style','goal','notes','total_cost_usd','duration_seconds','attempt_count','page_regenerations','first_pass_reviews','revision_id','outcome','evaluation_rating','evaluation_usable','evaluation_notes','created_at','completed_at'];
      const rows=(await client.query(`SELECT g.id,g.status,g.provider,g.prompt_version,s.name AS subject,t.title AS topic,g.input->>'ageMin' AS age_min,g.input->>'ageMax' AS age_max,g.input->>'pageCount' AS page_count,
        g.input->>'activityStyle' AS activity_style,g.input->>'goal' AS goal,g.input->>'notes' AS notes,g.total_cost_usd,extract(epoch FROM g.completed_at-g.started_at) AS duration_seconds,
        (SELECT count(*) FROM generation_attempt a WHERE a.request_id=g.id) AS attempt_count,(SELECT count(*) FROM generation_attempt a WHERE a.request_id=g.id AND a.stage='page_image' AND a.iteration>1 AND a.status='succeeded') AS page_regenerations,
        (SELECT count(*) FROM generation_attempt a WHERE a.request_id=g.id AND a.stage='image_review' AND a.iteration=1 AND a.response->>'verdict'='pass') AS first_pass_reviews,
        g.revision_id,g.outcome,g.evaluation_rating,g.evaluation_usable,g.evaluation_notes,g.created_at,g.completed_at
        FROM generation_request g LEFT JOIN topic t ON t.id=(g.input->>'topicId')::uuid LEFT JOIN subject s ON s.id=t.subject_id ORDER BY g.created_at`)).rows;
      return csv(rows,columns);
    }
    const columns=['request_id','id','stage','page_number','iteration','try_number','provider','model','prompt_version','status','cost_basis','estimated_usd','cost_usd','latency_ms','text_input_tokens','cached_input_tokens','image_input_tokens','output_tokens','image_output_tokens','reasoning_tokens','provider_request_id','verdict','error','system_prompt','user_prompt','parameters','response','created_at'];
    const rows=(await client.query(`SELECT request_id,id,stage,page_number,iteration,try_number,provider,model,prompt_version,status,cost_basis,estimated_usd,cost_usd,latency_ms,text_input_tokens,cached_input_tokens,image_input_tokens,
      output_tokens,image_output_tokens,reasoning_tokens,provider_request_id,response->>'verdict' AS verdict,error,system_prompt,user_prompt,parameters,response,created_at FROM generation_attempt ORDER BY seq`)).rows;
    return csv(rows,columns);
  });
}
