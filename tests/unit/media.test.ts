import {describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {normaliseImage} from '@/server/media/image';
import {signAssetLink,verifyAssetLink} from '@/server/media/links';
import {readStorageConfig} from '@/config/storage';
describe('safe image storage',()=>{
  it('decodes images and produces metadata-free webp derivatives',async()=>{
    const input=await sharp({create:{width:120,height:90,channels:3,background:'#ffde90'}}).png().toBuffer();
    const output=await normaliseImage(input,'image/png');
    expect(output.width).toBe(120);expect(output.height).toBe(90);
    expect((await sharp(output.original).metadata()).format).toBe('webp');
    expect((await sharp(output.preview).metadata()).exif).toBeUndefined();
  });
  it('rejects spoofed, executable and oversize uploads',async()=>{
    await expect(normaliseImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),'image/svg+xml')).rejects.toThrow();
    await expect(normaliseImage(Buffer.from('not a png'),'image/png')).rejects.toThrow();
    const png=await sharp({create:{width:10,height:10,channels:3,background:'white'}}).png().toBuffer();
    await expect(normaliseImage(png,'image/jpeg')).rejects.toThrow();
    await expect(normaliseImage(Buffer.alloc(8*1024*1024+1),'image/png')).rejects.toThrow();
  });
  it('binds grants to asset, variant, actor and a short expiry',()=>{
    const secret='x'.repeat(48),expires=Math.floor(Date.now()/1000)+60;
    const signature=signAssetLink(secret,'asset','preview','parent-a',expires);
    expect(verifyAssetLink(secret,'asset','preview','parent-a',expires,signature)).toBe(true);
    expect(verifyAssetLink(secret,'asset','original','parent-a',expires,signature)).toBe(false);
    expect(verifyAssetLink(secret,'asset','preview','parent-b',expires,signature)).toBe(false);
    expect(verifyAssetLink(secret,'asset','preview','parent-a',expires-120,signature)).toBe(false);
    expect(verifyAssetLink(secret,'asset','preview','parent-a',expires+600,signature)).toBe(false);
  });
  it('rejects oversized pixel dimensions and animated WebP even when compressed bytes are small',async()=>{
    const large=await sharp({create:{width:4500,height:4500,channels:3,background:'white'}}).png().toBuffer();
    expect(large.length).toBeLessThan(8*1024*1024);
    await expect(normaliseImage(large,'image/png')).rejects.toThrow();
    const frames=Buffer.concat([Buffer.alloc(300,255),Buffer.alloc(300,0)]);
    const animated=await sharp(frames,{raw:{width:10,height:20,channels:3,pageHeight:10}}).webp({loop:0,delay:[100,100]}).toBuffer();
    expect((await sharp(animated).metadata()).pages).toBe(2);
    await expect(normaliseImage(animated,'image/webp')).rejects.toThrow();
  });
  it('requires private storage credentials and HTTPS for remote endpoints',()=>{
    expect(()=>readStorageConfig({})).toThrow();
    expect(()=>readStorageConfig({APP_ENV:'production',S3_BUCKET:'entrello',S3_ENDPOINT:'http://remote.example'})).toThrow();
    expect(readStorageConfig({APP_ENV:'development',S3_BUCKET:'entrello',S3_ENDPOINT:'http://127.0.0.1:8333',S3_ACCESS_KEY_ID:'local',S3_SECRET_ACCESS_KEY:'local-secret'}).forcePathStyle).toBe(true);
  });
});
