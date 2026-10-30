import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getAuthorisedAsset} from '@/server/media/service';
import {getPool} from '@/server/db/client';
import {signAssetLink} from '@/server/media/links';
import {readAuthConfig} from '@/config/auth';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=validId((await params).id),actor=(await currentParent(request.headers))?.id??null;
  const variant=new URL(request.url).searchParams.get('variant')==='original'?'original':'preview';
  await getAuthorisedAsset(getPool(),actor,id,variant);
  const expires=Math.floor(Date.now()/1000)+60,signature=signAssetLink(readAuthConfig(process.env).secret,id,variant,actor,expires);
  return Response.json({url:`/api/media/${id}/file?variant=${variant}&expires=${expires}&signature=${signature}`,expires},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
