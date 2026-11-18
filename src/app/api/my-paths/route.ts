import {memberRequest,apiError,documentBody} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {createParentPath,myPaths} from '@/server/paths/parent';
import {track} from '@/server/analytics/track';
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{const parent=await memberRequest(request);return Response.json(await myPaths(getPool(),parent.id),{headers});}catch(error){return apiError(error);}}
// {document} starts a new path. Parents can't copy Entrello's or other parents' paths.
export async function POST(request:Request){try{
  const parent=await memberRequest(request,true),body=await documentBody(request);
  if(!(await consumeLimit(getPool(),`my-path:${parent.id}`,60,3600)).allowed)throw new ContentError("You've saved a lot of paths just now. Please try again in a little while.",429);
  const result=await createParentPath(getPool(),parent.id,body.document);
  track(getPool(),'path_create',{headers:request.headers,actor:parent.id,dims:{from:'new'}});
  return Response.json(result,{status:201,headers});
}catch(error){return apiError(error);}}
