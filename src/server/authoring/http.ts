import 'server-only';
import {currentParent,requireParent} from '../auth/session';
import {readAuthConfig} from '@/config/auth';
import {ContentError,uuidPattern} from '@/features/authoring/document';
import {boundedText,InvalidBody} from '../auth/request-body';
import {redirect} from 'next/navigation';
import {counter,log} from '../observability';

const apiErrors=counter('entrello.api.errors','{error}','API errors by kind: validation (4xx we expected), conflict, forbidden, unexpected.');
export async function adminRequest(request:Request,write=false){
  if(write&&!readAuthConfig(process.env).trustedOrigins.includes(request.headers.get('origin')??'')) throw new ContentError('Please use Lesson Studio to make this change.',403);
  const parent=await currentParent(request.headers);
  if(!parent) throw new ContentError('Please sign in first.',401);
  if(parent.role!=='admin') throw new ContentError('Administrator access is required.',403);
  return parent;
}
// Moderators and administrators, such as for the blog.
export async function reviewerRequest(request:Request,write=false){
  if(write&&!readAuthConfig(process.env).trustedOrigins.includes(request.headers.get('origin')??'')) throw new ContentError('Please use the Entrello admin area to make this change.',403);
  const parent=await currentParent(request.headers);
  if(!parent) throw new ContentError('Please sign in first.',401);
  if(parent.role!=='admin'&&parent.role!=='moderator') throw new ContentError('This needs a moderator or administrator account.',403);
  return parent;
}
// Any signed-in account; services and RLS decide what it may do.
export async function memberRequest(request:Request,write=false){
  if(write&&!readAuthConfig(process.env).trustedOrigins.includes(request.headers.get('origin')??'')) throw new ContentError('Please use Entrello to make this change.',403);
  const parent=await currentParent(request.headers);
  if(!parent) throw new ContentError('Please sign in first.',401);
  return parent;
}
export async function requireReviewer(){const parent=await requireParent();if(parent.role!=='admin'&&parent.role!=='moderator') redirect('/account');return parent;}
export async function requireAdmin(){const parent=await requireParent();if(parent.role!=='admin') redirect('/account');return parent;}
export function validId(id:string){if(!uuidPattern.test(id)) throw new ContentError('This item could not be found.',404);return id;}
export async function documentBody(request:Request){try{const value=JSON.parse(await boundedText(request,128*1024));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value;}catch(error){if(error instanceof InvalidBody) throw error;throw new ContentError('Check the lesson fields and try again.');}}
export function apiError(error:unknown){
  if(error instanceof ContentError||error instanceof InvalidBody){apiErrors.add(1,{kind:error.status===401||error.status===403?'forbidden':error.status===429?'rate_limited':error.status===404?'not_found':'validation',status:error.status});return Response.json({message:error.message},{status:error.status,headers:{'Cache-Control':'no-store'}});}
  const code=typeof error==='object'&&error&&'code'in error?error.code:'';
  if(code==='23503'||code==='23514'||code==='42501'){apiErrors.add(1,{kind:'validation',status:400});return Response.json({message:'Check the topic and images. Images must be ready, and approved content needs a new draft revision.'},{status:400,headers:{'Cache-Control':'no-store'}});}
  if(code==='23505'||code==='40001'||code==='40P01'){apiErrors.add(1,{kind:'conflict',status:409});return Response.json({message:'Another change happened at the same time. Your text is still here; reload before trying again.'},{status:409,headers:{'Cache-Control':'no-store'}});}
  apiErrors.add(1,{kind:'unexpected',status:503});log.error('api.operation_failed',error);
  return Response.json({message:'We could not complete that action. Your changes are still here. Please try again.'},{status:503,headers:{'Cache-Control':'no-store'}});
}
