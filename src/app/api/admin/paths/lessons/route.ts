import {memberRequest,apiError} from '@/server/authoring/http';
import {pathLessonQuery,searchPathLessons} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
// Add existing lessons on the path editor: published lessons matching the filters, newest first. Reviewers only.
export async function GET(request:Request){try{const actor=await memberRequest(request),query=pathLessonQuery(Object.fromEntries(new URL(request.url).searchParams));return Response.json(await searchPathLessons(getPool(),actor.id,query),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
