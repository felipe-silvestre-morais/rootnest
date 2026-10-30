import {adminRequest,apiError,documentBody,validId} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {addTopic,createSubject,declineSuggestion,setSubjectIcon,updateSubject} from '@/server/subjects/service';
const subjectId=(value:unknown)=>{if(typeof value!=='string'||!/^[a-z0-9][a-z0-9-]{0,62}$/.test(value))throw new ContentError('This subject could not be found.',404);return value;};
import {ContentError} from '@/features/authoring/document';
const headers={'Cache-Control':'no-store'};
// Administrators add subjects and topics and decide parents' suggestions.
export async function POST(request:Request){try{
  const admin=await adminRequest(request,true),body=await documentBody(request),pool=getPool();
  switch(body.action){
    case 'create':return Response.json(await createSubject(pool,admin.id,{...body,suggestionId:body.suggestionId?validId(String(body.suggestionId)):undefined}),{status:201,headers});
    case 'topic':{if(typeof body.subjectId!=='string'||!/^[a-z0-9][a-z0-9-]{0,62}$/.test(body.subjectId))throw new ContentError('This subject could not be found.',404);return Response.json(await addTopic(pool,admin.id,body.subjectId,body.title),{status:201,headers});}
    case 'icon':{if(typeof body.subjectId!=='string'||!/^[a-z0-9][a-z0-9-]{0,62}$/.test(body.subjectId))throw new ContentError('This subject could not be found.',404);return Response.json(await setSubjectIcon(pool,admin.id,body.subjectId,body.icon),{headers});}
    case 'update':return Response.json(await updateSubject(pool,admin.id,subjectId(body.subjectId),body),{headers});
    case 'decline':return Response.json(await declineSuggestion(pool,admin.id,validId(String(body.suggestionId)),body.note),{headers});
    default:throw new ContentError('Choose what to do.');
  }
}catch(error){return apiError(error);}}
