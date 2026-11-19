import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {lessonOriginal} from '@/server/render/service';
import {fileResponse} from '@/server/render/http';
import {ContentError} from '@/features/authoring/document';
// Admins only: a saved page image as stored, without the Entrello footer.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=validId((await params).id),page=new URL(request.url).searchParams.get('page')??'1',actor=(await currentParent(request.headers))?.id??null;
  if(!/^[12]$/.test(page))throw new ContentError('Choose page 1 or 2.');
  const file=await lessonOriginal(getPool(),getObjectStore(),actor,id,Number(page));
  return fileResponse(file.bytes,file.mimeType,file.filename,'attachment',{'Cache-Control':'private, no-store'});
}catch(error){return apiError(error);}}
