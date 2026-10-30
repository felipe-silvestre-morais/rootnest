import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getAuthorisedAsset} from '@/server/media/service';
import {getObjectStore} from '@/server/media/store';
import {getPool} from '@/server/db/client';
import {verifyAssetLink} from '@/server/media/links';
import {readAuthConfig} from '@/config/auth';
import {ContentError} from '@/features/authoring/document';
import {watermarkStrip} from '@/server/render/a4';
import {readSiteAddress} from '@/config/site';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=validId((await params).id),query=new URL(request.url).searchParams,actor=(await currentParent(request.headers))?.id??null;
  const variant=query.get('variant')==='original'?'original':'preview';
  if(!verifyAssetLink(readAuthConfig(process.env).secret,id,variant,actor,Number(query.get('expires')),query.get('signature')??'')) throw new ContentError('This image link expired. Refresh the page to load it again.',403);
  // Recheck current ownership/publication; signed URLs do not bypass withdrawal.
  const asset=await getAuthorisedAsset(getPool(),actor,id,variant),stored=await getObjectStore().get(asset.key);
  const bytes=asset.watermark?await watermarkStrip(stored,readSiteAddress()):stored;
  return new Response(new Uint8Array(bytes),{headers:{'Content-Type':asset.mimeType,'Content-Length':String(bytes.length),'Cache-Control':'private, no-store','Content-Disposition':`${variant==='original'?'attachment':'inline'}; filename="${asset.filename}"`,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}catch(error){return apiError(error);}}
