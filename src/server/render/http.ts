import 'server-only';

// Signed-in readers are limited per account; anonymous readers per trusted ingress IP when configured.
export function renderLimitKey(request:Request,actor:string|null){
  if(actor)return `actor:${actor}`;
  const header=process.env.AUTH_TRUSTED_IP_HEADER,ip=header?request.headers.get(header)?.split(',')[0]?.trim():'';
  return ip?`ip:${ip}`:'anonymous';
}
export function fileResponse(bytes:Buffer,mimeType:string,filename:string,disposition:'attachment'|'inline'){
  return new Response(new Uint8Array(bytes),{headers:{'Content-Type':mimeType,'Content-Length':String(bytes.length),'Cache-Control':'private, no-store','Content-Disposition':`${disposition}; filename="${filename}"`,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}
