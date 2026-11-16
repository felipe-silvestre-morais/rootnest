import {memberRequest,apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {renderAssetPreview} from '@/server/render/service';
import {fileResponse} from '@/server/render/http';
// Watermarked A4 preview of a page image chosen in Lesson Studio, before the draft is saved.
export async function GET(request:Request,{params}:{params:Promise<{assetId:string}>}){try{
  const actor=await memberRequest(request),id=validId((await params).assetId),query=new URL(request.url).searchParams;
  const count=query.get('count')==='2'?2:1,index=count===2&&query.get('page')==='2'?1:0;
  return fileResponse(await renderAssetPreview(getPool(),getObjectStore(),actor.id,id,index,count),'image/webp','entrello-preview.webp','inline');
}catch(error){return apiError(error);}}
