import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {renderLessonFile} from '@/server/render/service';
import {fileResponse,renderLimitKey,sheetCache} from '@/server/render/http';
import {ContentError} from '@/features/authoring/document';
// Screen-resolution watermarked A4 sheet for a saved revision page; size=card is the smaller copy for cards (page 1).
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=validId((await params).id),query=new URL(request.url).searchParams,page=query.get('page')??'1',card=query.get('size')==='card',actor=(await currentParent(request.headers))?.id??null;
  if(page!=='1'&&page!=='2') throw new ContentError('Choose page 1 or 2.');
  if(card&&page!=='1') throw new ContentError('Cards show page 1.');
  const cached=request.headers.get('if-none-match')?.replace(/^W\//,'').replace(/"/g,'')??null;
  const render=await renderLessonFile(getPool(),getObjectStore(),actor,id,card?'card-1':`preview-${page}`,renderLimitKey(request,actor),cached);
  const cache=sheetCache(render.fingerprint,render.published);
  if(!render.bytes)return new Response(null,{status:304,headers:cache});
  return fileResponse(render.bytes,render.mimeType,render.filename,'inline',cache);
}catch(error){return apiError(error);}}
