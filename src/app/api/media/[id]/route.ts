import {memberRequest,apiError,validId} from '@/server/authoring/http';
import {deleteAsset} from '@/server/media/service';
import {getPool} from '@/server/db/client';
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){try{const actor=await memberRequest(request,true);await deleteAsset(getPool(),actor.id,validId((await params).id));return new Response(null,{status:204});}catch(error){return apiError(error);}}
