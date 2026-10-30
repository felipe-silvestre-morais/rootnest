import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {moderateReview} from '@/server/community/service';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  await moderateReview(getPool(),parent.id,(await params).id,body.action,body.note);
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
