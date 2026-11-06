import {adminRequest,apiError,validId} from '@/server/authoring/http';
import {pathDeletePlan} from '@/server/paths/delete';
import {getPool} from '@/server/db/client';
type Context={params:Promise<{id:string}>};
// What deleting the path would do, for the confirmation dialog.
export async function GET(request:Request,{params}:Context){try{const actor=await adminRequest(request);return Response.json(await pathDeletePlan(getPool(),actor.id,validId((await params).id)),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
