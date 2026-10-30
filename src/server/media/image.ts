import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {ContentError} from '@/features/authoring/document';
export const MAX_IMAGE_BYTES=8*1024*1024;
export async function normaliseImage(input:Buffer,contentType:string){
  if(input.length<1||input.length>MAX_IMAGE_BYTES) throw new ContentError('Choose an image up to 8 MB.',413);
  const types:Record<string,string>={'image/png':'png','image/jpeg':'jpeg','image/webp':'webp'};
  if(!types[contentType]) throw new ContentError('Choose a PNG, JPEG or WebP image.');
  try {
    const image=sharp(input,{limitInputPixels:20_000_000,failOn:'warning'});
    const meta=await image.metadata();
    if(meta.format!==types[contentType]||(meta.pages??1)!==1||!meta.width||!meta.height||meta.width*meta.height>20_000_000) throw new Error('Invalid image');
    const {data:original,info}=await image.rotate().webp({quality:90}).toBuffer({resolveWithObject:true});
    const preview=await sharp(original).resize({width:640,height:640,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();
    if(original.length>MAX_IMAGE_BYTES) throw new Error('Output exceeds limit');
    return {original,preview,width:info.width,height:info.height,sha256:createHash('sha256').update(original).digest('hex')};
  } catch {throw new ContentError('That image could not be read. Choose a non-animated PNG, JPEG or WebP up to 20 million pixels.');}
}
