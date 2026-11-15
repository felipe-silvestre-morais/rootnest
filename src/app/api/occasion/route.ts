import {getPool} from '@/server/db/client';
import {siteOccasion} from '@/server/occasions/service';
import {log} from '@/server/observability';
export const dynamic='force-dynamic';
// The site's occasion theme, for the decorations every page draws after it loads. It holds nothing private, so
// browsers may keep it for a short while; a change shows for everyone within about a minute.
export async function GET(){
  try{return Response.json({occasion:await siteOccasion(getPool())},{headers:{'Cache-Control':'public, max-age=30, stale-while-revalidate=30'}});}
  catch(error){log.error('api.operation_failed',error,{area:'occasion_read'});return Response.json({occasion:'none'},{headers:{'Cache-Control':'no-store'}});}
}
