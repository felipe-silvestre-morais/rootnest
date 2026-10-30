import {memberRequest,apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {assetPrintChecks} from '@/server/render/service';
// Advisory print checks for the page images currently chosen in Lesson Studio.
export async function GET(request:Request){try{
  const actor=await memberRequest(request),ids=(new URL(request.url).searchParams.get('assets')??'').split(',').filter(Boolean).map(validId);
  return Response.json({warnings:await assetPrintChecks(getPool(),getObjectStore(),actor.id,ids)},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
