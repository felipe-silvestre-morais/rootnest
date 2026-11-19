import {describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {renderSheetImage} from '@/server/render/a4';

// A fine checkerboard: sharp wherever it is left alone, flat grey wherever it is blurred.
async function checkerboard(width:number,height:number){
  const cell=6,raw=Buffer.alloc(width*height*3);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const v=((Math.floor(x/cell)+Math.floor(y/cell))%2)?0:255;raw.fill(v,(y*width+x)*3,(y*width+x)*3+3);}
  return sharp(raw,{raw:{width,height,channels:3}}).png().toBuffer();
}
const site={address:'entrello.test',url:'https://entrello.test'};
async function spread(image:Buffer,top:number,bottom:number){
  const meta=await sharp(image).metadata(),w=meta.width!,h=meta.height!;
  const region=await sharp(image).extract({left:Math.round(w*0.1),top:Math.round(h*top),width:Math.round(w*0.15),height:Math.round(h*(bottom-top))}).greyscale().toBuffer();
  // stats() on a chained crop reads the whole image, so crop to a buffer first.
  return (await sharp(region).stats()).channels[0].stdev;
}

describe('locked page 1 preview',()=>{
  it('keeps the top third readable and blurs the rest of the page',async()=>{
    const page={image:await checkerboard(1240,1754),width:1240,height:1754};
    const locked=await renderSheetImage(page,site,{dpi:72,format:'png',locked:true});
    const open=await renderSheetImage(page,site,{dpi:72,format:'png'});
    // Left edge of the top third, clear of the diagonal mark: the pattern survives as it does on the open copy.
    expect(await spread(locked,0.05,0.12)).toBeGreaterThan(await spread(open,0.05,0.12)*0.9);
    // Low on the page, under the blur: the pattern is gone. The open copy still has it there.
    expect(await spread(locked,0.8,0.9)).toBeLessThan(10);
    expect(await spread(open,0.8,0.9)).toBeGreaterThan(50);
  });
  it('marks the sharp part and draws the Go Premium band',async()=>{
    const blank=await sharp({create:{width:1240,height:1754,channels:3,background:'#ffffff'}}).png().toBuffer();
    const page={image:blank,width:1240,height:1754};
    const locked=await renderSheetImage(page,site,{dpi:72,format:'png',locked:true});
    const open=await renderSheetImage(page,site,{dpi:72,format:'png'});
    // A blank page stays plain when open; locked, the watermark shows in the top third and the band below it.
    const region=async(image:Buffer,top:number,bottom:number)=>{const meta=await sharp(image).metadata(),w=meta.width!,h=meta.height!;
      return (await sharp(image).extract({left:Math.round(w*0.15),top:Math.round(h*top),width:Math.round(w*0.7),height:Math.round(h*(bottom-top))}).greyscale().toBuffer().then(crop=>sharp(crop).stats())).channels[0].stdev;};
    expect(await region(locked,0.1,0.25)).toBeGreaterThan(await region(open,0.1,0.25)+5);
    expect(await region(locked,0.5,0.75)).toBeGreaterThan(await region(open,0.5,0.75)+5);
    // The Entrello footer stays as sharp as on the open copy.
    expect(Math.abs(await region(locked,0.976,0.99)-await region(open,0.976,0.99))).toBeLessThan(2);
  });
});
