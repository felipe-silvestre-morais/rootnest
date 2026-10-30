import {describe,expect,it} from 'vitest';
import sharp from 'sharp';
import {PDFArray,PDFDict,PDFDocument,PDFName,PDFString} from 'pdf-lib';
import {readSiteAddress} from '@/config/site';
import {layoutSheet,renderSheetImage,renderLessonPdf,renderGuidePdf,printChecks,watermarkStrip,ownBytes,A4} from '@/server/render/a4';

const site={address:'rootnest.app',url:'https://rootnest.app'};
async function page(width:number,height:number,background='#ffde90'){
  // A dark centre mark gives contrast like real artwork.
  const mark=await sharp({create:{width:Math.round(width/2),height:Math.round(height/2),channels:3,background:'#2b304b'}}).png().toBuffer();
  return {image:await sharp({create:{width,height,channels:3,background}}).composite([{input:mark,gravity:'centre'}]).png().toBuffer(),width,height};
}
async function pixel(image:Buffer,x:number,y:number){const {data,info}=await sharp(image).raw().toBuffer({resolveWithObject:true});const i=(y*info.width+x)*info.channels;return [data[i],data[i+1],data[i+2]];}
async function hasBrandBlue(image:Buffer,top:number,bottom:number,tolerance=12){
  const {data,info}=await sharp(image).raw().toBuffer({resolveWithObject:true});
  for(let y=top;y<bottom;y++)for(let x=0;x<info.width;x++){const i=(y*info.width+x)*info.channels;if(Math.abs(data[i]-0x40)<tolerance&&Math.abs(data[i+1]-0x57)<tolerance&&Math.abs(data[i+2]-0xd6)<tolerance)return true;}
  return false;
}

describe('watermark address',()=>{
  it('prefers a validated SITE_ADDRESS and falls back to the APP_URL host',()=>{
    expect(readSiteAddress({SITE_ADDRESS:'Rootnest.app'})).toEqual({address:'rootnest.app',url:'https://rootnest.app'});
    expect(()=>readSiteAddress({SITE_ADDRESS:'https://rootnest.app/path'})).toThrow();
    expect(()=>readSiteAddress({SITE_ADDRESS:'<script>'})).toThrow();
    expect(readSiteAddress({APP_URL:'https://www.rootnest.app'})).toEqual({address:'rootnest.app',url:'https://www.rootnest.app'});
    expect(readSiteAddress({})).toEqual({address:'rootnest',url:''});
  });
});

describe('A4 sheet layout',()=>{
  it('fits artwork inside the margins, above a reserved watermark footer, without cropping',()=>{
    const portrait=layoutSheet(1240,1754);
    expect(portrait.width).toBeCloseTo(A4.width);expect(portrait.placed.width/portrait.placed.height).toBeCloseTo(1240/1754,3);
    expect(portrait.placed.y+portrait.placed.height).toBeLessThanOrEqual(portrait.footerY);
    expect(portrait.placed.x).toBeGreaterThanOrEqual(A4.margin);
    const landscape=layoutSheet(1754,1240);
    expect(landscape.width).toBeCloseTo(A4.height);expect(landscape.height).toBeCloseTo(A4.width);
    expect(landscape.placed.y+landscape.placed.height).toBeLessThanOrEqual(landscape.footerY);
  });
  it('renders a full A4 preview with untouched artwork and a branded footer',async()=>{
    const source=await page(620,877),preview=await renderSheetImage(source,site,{dpi:96,format:'webp'});
    const meta=await sharp(preview).metadata();
    expect(meta.format).toBe('webp');expect(meta.width).toBe(794);expect(meta.height).toBe(1123);
    const sheet=layoutSheet(620,877),px=96/72;
    expect(await pixel(preview,Math.round((sheet.placed.x+4)*px),Math.round((sheet.placed.y+4)*px))).toEqual(expect.arrayContaining([expect.any(Number)]));
    const [r,g,b]=await pixel(preview,Math.round((sheet.placed.x+6)*px),Math.round((sheet.placed.y+6)*px));
    expect(r).toBeGreaterThan(230);expect(g).toBeGreaterThan(200);expect(b).toBeLessThan(170);
    expect(await hasBrandBlue(preview,Math.round(sheet.footerY*px),meta.height!,45)).toBe(true);
    expect(await hasBrandBlue(preview,0,Math.round(sheet.footerY*px))).toBe(false);
  });
  it('produces print-resolution PNG sheets',async()=>{
    const png=await renderSheetImage(await page(800,1100),site,{dpi:200,format:'png',index:1,count:2});
    const meta=await sharp(png).metadata();expect(meta.format).toBe('png');expect(meta.width).toBe(1654);expect(meta.height).toBe(2339);
  });
  it('adds a watermark strip below public thumbnails instead of covering them',async()=>{
    const thumb=await sharp({create:{width:452,height:640,channels:3,background:'#ffde90'}}).webp().toBuffer();
    const marked=await watermarkStrip(thumb,site),meta=await sharp(marked).metadata();
    expect(meta.width).toBe(452);expect(meta.height).toBeGreaterThan(640);
    expect(await hasBrandBlue(marked,640,meta.height!)).toBe(true);
    expect(await hasBrandBlue(marked,0,640)).toBe(false);
  });
});

describe('PDF output',()=>{
  it('creates one A4 page per lesson page with matching orientation and a promotional link',async()=>{
    const bytes=await renderLessonPdf([await page(1240,1754),await page(1754,1240)],{title:'Our big world'},site);
    const doc=await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);expect(doc.getTitle()).toBe('Our big world');
    const [first,second]=doc.getPages();
    expect(first.getWidth()).toBeCloseTo(A4.width);expect(first.getHeight()).toBeCloseTo(A4.height);
    expect(second.getWidth()).toBeCloseTo(A4.height);
    const annots=first.node.lookup(PDFName.of('Annots'),PDFArray),link=doc.context.lookup(annots.get(0),PDFDict);
    expect(link.lookup(PDFName.of('A'),PDFDict).lookup(PDFName.of('URI'),PDFString).decodeText()).toBe('https://rootnest.app');
  });
  it('embeds small page images whose bytes sit inside a shared buffer pool',async()=>{
    const bytes=await renderLessonPdf([await page(150,220)],{title:'Tiny'},site);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    const pooled=Buffer.concat([Buffer.alloc(16),await sharp({create:{width:20,height:20,channels:3,background:'#fff'}}).jpeg().toBuffer()]).subarray(16);
    expect(pooled.byteOffset).toBeGreaterThan(0);
    await expect((await PDFDocument.create()).embedJpg(pooled)).rejects.toThrow(/SOI/);
    await expect((await PDFDocument.create()).embedJpg(ownBytes(pooled))).resolves.toBeDefined();
  });
  it('keeps the parent guide separate and survives characters outside standard PDF fonts',async()=>{
    const guide=await renderGuidePdf({title:'Shapes ✓ everywhere',ageMin:3,ageMax:5,objectives:['Name a circle'],prerequisites:[],parentGuidance:'Walk around.\nPoint at round things — plates, clocks.',answers:Array.from({length:12},(_,i)=>`Answer ${i+1} `.repeat(30))},site);
    const doc=await PDFDocument.load(guide);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);expect(doc.getTitle()).toContain('parent guide');
  });
});

describe('print checks',()=>{
  it('flags soft resolution, unused sheet area, low greyscale contrast and mixed duplex orientation',async()=>{
    const small=await page(300,424),wide=await page(1800,400),flat={...await page(1240,1754),image:await sharp({create:{width:1240,height:1754,channels:3,background:'#d0d0d0'}}).png().toBuffer()};
    expect((await printChecks([small])).map(item=>item.kind)).toContain('resolution');
    expect((await printChecks([wide])).map(item=>item.kind)).toContain('fit');
    expect((await printChecks([flat])).map(item=>item.kind)).toContain('contrast');
    expect((await printChecks([await page(1240,1754),await page(1754,1240)])).map(item=>item.kind)).toContain('duplex');
    expect(await printChecks([await page(1654,2339)])).toEqual([]);
  });
});

describe('full-page artwork',()=>{
  it('fills nearly the whole A4 sheet, keeping a printable margin and the branding clear of the art',()=>{
    const sheet=layoutSheet(1240,1754);
    expect(sheet.placed.height/sheet.height).toBeGreaterThan(.94);expect(sheet.placed.width/sheet.width).toBeGreaterThan(.94);
    expect(sheet.placed.y+sheet.placed.height).toBeLessThanOrEqual(sheet.footerY);expect(sheet.footerY+A4.footer).toBeLessThanOrEqual(sheet.height-14);
  });
});
