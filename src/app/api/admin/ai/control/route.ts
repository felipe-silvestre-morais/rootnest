import {adminRequest,apiError,documentBody} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {setPilotPaused,setPromptTemplate} from '@/server/ai/service';
import {ContentError} from '@/features/authoring/document';
// Operational kill switch: pausing stops new provider calls at the next stage.
export async function POST(request:Request){try{
  const actor=await adminRequest(request,true),body=await documentBody(request);
  if('promptTemplate' in body){await setPromptTemplate(getPool(),actor.id,body.promptTemplate);return new Response(null,{status:204});}
  if('detailsTemplate' in body){await setPromptTemplate(getPool(),actor.id,body.detailsTemplate,'details');return new Response(null,{status:204});}
  if('pageTwoTemplate' in body){await setPromptTemplate(getPool(),actor.id,body.pageTwoTemplate,'pageTwo');return new Response(null,{status:204});}
  if('safetyRules' in body){await setPromptTemplate(getPool(),actor.id,body.safetyRules,'safety');return new Response(null,{status:204});}
  if('pathTemplate' in body){await setPromptTemplate(getPool(),actor.id,body.pathTemplate,'path');return new Response(null,{status:204});}
  if(typeof body.paused!=='boolean') throw new ContentError('Choose pause or resume.');
  await setPilotPaused(getPool(),actor.id,body.paused);return new Response(null,{status:204});
}catch(error){return apiError(error);}}
