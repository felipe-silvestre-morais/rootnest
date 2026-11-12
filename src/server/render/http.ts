import 'server-only';
import {trustedClientIp} from '../auth/client-ip';

// Signed-in readers are limited per account; anonymous readers per trusted ingress IP when configured.
export function renderLimitKey(request:Request,actor:string|null){
  if(actor)return `actor:${actor}`;
  // A value that is not one address was not written by the trusted ingress; such readers share one allowance.
  const ip=trustedClientIp(request.headers);
  return ip?`ip:${ip}`:'anonymous';
}
export function fileResponse(bytes:Buffer,mimeType:string,filename:string,disposition:'attachment'|'inline',cache:Record<string,string>={'Cache-Control':'private, no-store'}){
  return new Response(new Uint8Array(bytes),{headers:{'Content-Type':mimeType,'Content-Length':String(bytes.length),...cache,'Content-Disposition':`${disposition}; filename="${filename}"`,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}
// Sheet images on cards and lesson pages: a published lesson's file is kept for a few minutes, then checked again
// cheaply by its fingerprint; a draft is checked every time, so editors see their latest pages.
export function sheetCache(fingerprint:string,published:boolean){return {'Cache-Control':published?'private, max-age=300':'private, no-cache',ETag:`"${fingerprint}"`};}
