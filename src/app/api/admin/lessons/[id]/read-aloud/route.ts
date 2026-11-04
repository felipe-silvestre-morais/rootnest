import {adminRequest,apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {readVoiceConfig} from '@/config/voice';
import {createVoiceProvider} from '@/server/voice/provider';
import {makeReadAloud} from '@/server/voice/service';
export const maxDuration=180;
// POST makes the read-aloud audio from the lesson's saved script.
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const actor=await adminRequest(request,true),config=readVoiceConfig();
  return Response.json(await makeReadAloud(getPool(),getObjectStore(),actor.id,validId((await params).id),config,createVoiceProvider(config)),{status:201});
}catch(error){return apiError(error);}}
