import {adminRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {ContentError} from '@/features/authoring/document';
import {createDetailsRefresh,createPageEdit,lessonTools,resolveLessonTool} from '@/server/ai/lesson-tools';
import {track} from '@/server/analytics/track';
type Context={params:Promise<{id:string}>};
// GET lists the lesson's redraws and details refreshes waiting for the admin; Lesson Studio polls it while one runs.
export async function GET(request:Request,{params}:Context){try{const actor=await adminRequest(request);return Response.json({tools:await lessonTools(getPool(),actor.id,validId((await params).id))},{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
// POST queues a page redraw ({action:'redraw',page,assetId,change}) or a details refresh ({action:'refresh',assetIds,notes}).
export async function POST(request:Request,{params}:Context){try{
  const actor=await adminRequest(request,true),id=validId((await params).id),raw=await documentBody(request);
  const {action,page,...body}=(raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}) as Record<string,unknown>;
  if(action==='redraw'){const created=await createPageEdit(getPool(),actor.id,readAiConfig(),id,Number(page),body);track(getPool(),'ai_request',{headers:request.headers,actor:actor.id,dims:{kind:'page_edit'}});return Response.json(created,{status:201});}
  if(action==='refresh'){const created=await createDetailsRefresh(getPool(),actor.id,readAiConfig(),id,body);track(getPool(),'ai_request',{headers:request.headers,actor:actor.id,dims:{kind:'details_refresh'}});return Response.json(created,{status:201});}
  throw new ContentError('Check the request and try again.');
}catch(error){return apiError(error);}}
// PUT records that the admin used a result or set it aside ({requestId,resolution:'used'|'dismissed'}).
export async function PUT(request:Request,{params}:Context){try{
  const actor=await adminRequest(request,true),body=await documentBody(request);
  await resolveLessonTool(getPool(),actor.id,validId((await params).id),body);
  track(getPool(),'ai_draft',{headers:request.headers,actor:actor.id,dims:{resolution:body.resolution}});
  return new Response(null,{status:204});
}catch(error){return apiError(error);}}
