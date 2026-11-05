import {adminRequest,apiError} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {aiActivity} from '@/server/ai/service';
// The admin's running and just-finished AI requests, polled by the notice on every page.
export async function GET(request:Request){try{const actor=await adminRequest(request);return Response.json({items:await aiActivity(getPool(),actor.id)},{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
