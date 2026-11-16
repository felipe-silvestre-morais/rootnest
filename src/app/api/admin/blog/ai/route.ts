import {apiError,documentBody,reviewerRequest} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {createProvider} from '@/server/ai/worker';
import {draftPostWithAi} from '@/server/blog/ai';
// Drafts a post's title, summary and text from a request. Nothing is saved: the editor fills its fields.
export async function POST(request:Request){try{
  const actor=await reviewerRequest(request,true),config=readAiConfig();
  return Response.json(await draftPostWithAi({pool:getPool(),provider:createProvider(config),config},actor.id,await documentBody(request)),{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
export const maxDuration=120;
