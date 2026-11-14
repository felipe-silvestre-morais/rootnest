import {currentParent} from '@/server/auth/session';
import {apiError,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {getObjectStore} from '@/server/media/store';
import {readAloudAudio} from '@/server/voice/service';
import {track} from '@/server/analytics/track';
// The lesson's read-aloud audio, for everyone who can open the lesson. Byte ranges let the player seek.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const actor=(await currentParent(request.headers))?.id??null,audio=await readAloudAudio(getPool(),actor,validId((await params).id));
  const bytes=await getObjectStore().get(audio.key),size=bytes.length;
  const headers={'Content-Type':audio.type,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline; filename="rootnest-read-aloud"'};
  const range=/^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range')??'');
  // The player asks for byte ranges while seeking; only the first request of a play counts.
  if(!range||range[1]==='0'||(!range[1]&&!range[2]))track(getPool(),'read_aloud',{headers:request.headers,actor});
  if(range&&(range[1]||range[2])){
    const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2])),end=range[1]&&range[2]?Math.min(size-1,Number(range[2])):size-1;
    if(start>=size||start>end) return new Response(null,{status:416,headers:{...headers,'Content-Range':`bytes */${size}`}});
    return new Response(new Uint8Array(bytes.subarray(start,end+1)),{status:206,headers:{...headers,'Content-Length':String(end-start+1),'Content-Range':`bytes ${start}-${end}/${size}`}});
  }
  return new Response(new Uint8Array(bytes),{headers:{...headers,'Content-Length':String(size)}});
}catch(error){return apiError(error);}}
