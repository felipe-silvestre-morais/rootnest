import {createHmac,timingSafeEqual} from 'node:crypto';
function message(id:string,variant:string,actor:string|null,expires:number){return JSON.stringify([id,variant,actor??'',expires]);}
export function signAssetLink(secret:string,id:string,variant:string,actor:string|null,expires:number){return createHmac('sha256',secret).update('entrello-media-v1:').update(message(id,variant,actor,expires)).digest('base64url');}
export function verifyAssetLink(secret:string,id:string,variant:string,actor:string|null,expires:number,signature:string){
  const now=Math.floor(Date.now()/1000);
  if(!Number.isInteger(expires)||expires<=now||expires>now+60||!/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
  const expected=signAssetLink(secret,id,variant,actor,expires);
  return timingSafeEqual(Buffer.from(expected),Buffer.from(signature));
}
