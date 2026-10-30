import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {renderLesson} from '@/server/render/service';
import {fileResponse,renderLimitKey} from '@/server/render/http';
import {ContentError} from '@/features/authoring/document';
// Screen-resolution watermarked A4 sheet for a saved revision page.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=validId((await params).id),page=new URL(request.url).searchParams.get('page')??'1',actor=(await currentParent(request.headers))?.id??null;
  if(page!=='1'&&page!=='2') throw new ContentError('Choose page 1 or 2.');
  const render=await renderLesson(getPool(),getObjectStore(),actor,id,`preview-${page}`,renderLimitKey(request,actor));
  return fileResponse(render.bytes,render.mimeType,render.filename,'inline');
}catch(error){return apiError(error);}}
