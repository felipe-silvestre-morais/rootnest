import {adminRequest,apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {generatePlannedLesson} from '@/server/paths/service';
type Context={params:Promise<{id:string}>};
// Queues the planned lesson with the choices it already holds; the path page follows its progress.
export async function POST(request:Request,{params}:Context){try{const actor=await adminRequest(request,true);return Response.json(await generatePlannedLesson(getPool(),actor.id,readAiConfig(),validId((await params).id)),{status:201});}catch(error){return apiError(error);}}
