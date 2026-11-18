import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {renderLesson,type RenderKind} from '@/server/render/service';
import {fileResponse,renderLimitKey} from '@/server/render/http';
import {ContentError} from '@/features/authoring/document';
import {after} from 'next/server';
import {recordLessonStat} from '@/server/beta/funnel';
import {track} from '@/server/analytics/track';
// Watermarked lesson PDF, parent guide PDF or a print-resolution A4 page image.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=validId((await params).id),query=new URL(request.url).searchParams,actor=(await currentParent(request.headers))?.id??null;
  const format=query.get('format')??'pdf',page=query.get('page');
  const kind=(format==='page'&&(page==='1'||page==='2')?`page-${page}`:format) as RenderKind;
  if(!['pdf','guide','page-1','page-2'].includes(kind)) throw new ContentError('Choose a PDF, parent guide or page image.');
  // intent=view: the on-screen page viewer, not a download. intent=print: the Print lesson button.
  const intent=query.get('intent');
  const render=await renderLesson(getPool(),getObjectStore(),actor,id,kind,renderLimitKey(request,actor),intent==='view');
  if(intent==='view')return fileResponse(render.bytes,render.mimeType,render.filename,'inline');
  track(getPool(),'download',{headers:request.headers,actor,dims:{format:kind as 'pdf'|'guide'|'page-1'|'page-2',intent:intent==='print'?'print':'download'}});after(async()=>{await recordLessonStat(getPool(),id,intent==='print'?'print':'download',request.headers);});
  return fileResponse(render.bytes,render.mimeType,render.filename,intent==='print'?'inline':'attachment');
}catch(error){return apiError(error);}}
