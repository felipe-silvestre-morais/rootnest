import {memberRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {consumeLimit} from '@/server/auth/rate-limit';
import {getPool} from '@/server/db/client';
import {after} from 'next/server';
import {deleteParentPath,myPath,restoreParentRevision,saveParentPath,shareParentPath,stopSharingParentPath} from '@/server/paths/parent';
import {recordFunnel} from '@/server/beta/funnel';
import {ContentError} from '@/features/authoring/document';
type Context={params:Promise<{id:string}>};
const headers={'Cache-Control':'no-store'};
async function limited(id:string){if(!(await consumeLimit(getPool(),`my-path:${id}`,60,3600)).allowed)throw new ContentError("You've saved a lot of paths just now. Please try again in a little while.",429);}
export async function GET(request:Request,{params}:Context){try{const parent=await memberRequest(request),path=await myPath(getPool(),parent.id,validId((await params).id));if(!path)throw new ContentError('This path could not be found.',404);return Response.json(path,{headers});}catch(error){return apiError(error);}}
export async function PUT(request:Request,{params}:Context){try{const parent=await memberRequest(request,true),body=await documentBody(request);await limited(parent.id);return Response.json(await saveParentPath(getPool(),parent.id,validId((await params).id),body.document,body.baseRevisionId),{headers});}catch(error){return apiError(error);}}
export async function POST(request:Request,{params}:Context){try{
  const parent=await memberRequest(request,true),body=await documentBody(request),id=validId((await params).id);await limited(parent.id);
  switch(body.action){
    case 'restore':return Response.json(await restoreParentRevision(getPool(),parent.id,id,validId(String(body.revisionId)),body.baseRevisionId),{headers});
    case 'share':{const result=await shareParentPath(getPool(),parent.id,id,body.baseRevisionId);after(()=>recordFunnel(getPool(),'path_share',request.headers));return Response.json(result,{headers});}
    case 'unshare':return Response.json(await stopSharingParentPath(getPool(),parent.id,id),{headers});
    default:throw new ContentError('Choose what to do with this path.');
  }
}catch(error){return apiError(error);}}
export async function DELETE(request:Request,{params}:Context){try{const parent=await memberRequest(request,true);return Response.json(await deleteParentPath(getPool(),parent.id,validId((await params).id)),{headers});}catch(error){return apiError(error);}}
