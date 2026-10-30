import {apiError,memberRequest,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {getReview} from '@/server/editorial/service';
import {assetPrintChecks} from '@/server/render/service';
// Print checks for the saved pages of a revision under review.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const actor=await memberRequest(request),review=await getReview(getPool(),actor.id,validId((await params).id));
  const assets=review.pages.map(page=>page.asset_id).filter(Boolean);
  return Response.json({warnings:assets.length?await assetPrintChecks(getPool(),getObjectStore(),actor.id,assets):[]},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
