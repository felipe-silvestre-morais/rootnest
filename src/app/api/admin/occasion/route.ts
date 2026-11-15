import {adminRequest,apiError,documentBody} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {setOccasion} from '@/server/occasions/service';
// Administrators choose the site's occasion theme, or "none" to turn it off.
export async function PUT(request:Request){try{
  const admin=await adminRequest(request,true),body=await documentBody(request);
  return Response.json({occasion:await setOccasion(getPool(),admin.id,body.occasion)},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
