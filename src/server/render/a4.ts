import sharp from 'sharp';
import {PDFDocument,PDFName,PDFString,StandardFonts,rgb,LineCapStyle,type PDFPage,type PDFFont} from 'pdf-lib';
import {splitAnswer} from '@/features/catalogue/answers';
import {watermark,slimWatermark,shapesToSvg,BRAND,FOOTER_HEIGHT,SLIM_HEIGHT,type Address,type Shape} from './watermark';

// Bump when output changes so stored renders are regenerated.
export const RENDER_VERSION=2;
// A 5 mm margin keeps artwork as large as home printers can reliably print; most cannot reach the paper's edge.
export const A4={width:595.28,height:841.89,margin:14.17,gap:3,footer:SLIM_HEIGHT} as const;
// The parent guide is reading text, so it keeps wider margins.
const guideMargin=28.35;
export type SourcePage={image:Buffer;width:number;height:number};
export type Sheet={width:number;height:number;box:{x:number;y:number;width:number;height:number};placed:{x:number;y:number;width:number;height:number};footerY:number};

// Points, y down from the sheet's top-left. The footer band is outside the image box.
export function layoutSheet(width:number,height:number):Sheet{
  const landscape=width>height,sheetW=landscape?A4.height:A4.width,sheetH=landscape?A4.width:A4.height;
  const box={x:A4.margin,y:A4.margin,width:sheetW-2*A4.margin,height:sheetH-2*A4.margin-A4.footer-A4.gap};
  const scale=Math.min(box.width/width,box.height/height),placedW=width*scale,placedH=height*scale;
  return {width:sheetW,height:sheetH,box,placed:{x:box.x+(box.width-placedW)/2,y:box.y+(box.height-placedH)/2,width:placedW,height:placedH},footerY:sheetH-A4.margin-A4.footer};
}
const pageLabel=(index:number,count:number)=>count>1?`Page ${index+1} of ${count}`:'';
function sheetSvg(sheet:Sheet,site:Address,label:string,px:number){
  const mark=slimWatermark(sheet.width-2*A4.margin,site,label);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(sheet.width*px)}" height="${Math.round(sheet.height*px)}" viewBox="0 0 ${sheet.width} ${sheet.height}"><g transform="translate(${A4.margin} ${sheet.footerY})">${shapesToSvg(mark.shapes)}</g></svg>`);
}

// A complete A4 sheet as an image: the untouched page artwork plus the watermark footer.
export async function renderSheetImage(page:SourcePage,site:Address,options:{dpi:number;format:'webp'|'png';index?:number;count?:number}){
  const sheet=layoutSheet(page.width,page.height),px=options.dpi/72;
  const width=Math.round(sheet.width*px),height=Math.round(sheet.height*px);
  const artwork=await sharp(page.image).resize(Math.max(1,Math.round(sheet.placed.width*px)),Math.max(1,Math.round(sheet.placed.height*px)),{fit:'fill'}).flatten({background:'#ffffff'}).toBuffer();
  const output=sharp({create:{width,height,channels:3,background:'#ffffff'}}).composite([
    {input:artwork,left:Math.round(sheet.placed.x*px),top:Math.round(sheet.placed.y*px)},
    {input:sheetSvg(sheet,site,pageLabel(options.index??0,options.count??1),px),left:0,top:0}
  ]);
  return options.format==='png'?output.png({compressionLevel:9}).toBuffer():output.webp({quality:82}).toBuffer();
}

// Add a footer strip below an arbitrary image (public thumbnails), never over its content.
export async function watermarkStrip(image:Buffer,site:Address){
  const meta=await sharp(image).metadata(),width=meta.width??1,height=meta.height??1;
  // A fixed 400 pt design scaled to the image width keeps the strip proportional.
  const design=400,viewW=design+16,viewH=FOOTER_HEIGHT+4,strip=Math.max(1,Math.round(width*viewH/viewW));
  const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${strip}" viewBox="0 0 ${viewW} ${viewH}"><rect width="100%" height="100%" fill="#ffffff"/><g transform="translate(8 2)">${shapesToSvg(watermark(design,site).shapes)}</g></svg>`);
  return sharp(image).flatten({background:'#ffffff'}).extend({bottom:strip,background:'#ffffff'}).composite([{input:svg,left:0,top:height}]).webp({quality:82}).toBuffer();
}

function colour(hex:string){const n=parseInt(hex.slice(1),16);return rgb((n>>16&255)/255,(n>>8&255)/255,(n&255)/255);}
function drawShapes(page:PDFPage,shapes:Shape[],left:number,top:number){
  for(const shape of shapes){
    const at=shape.at??{x:0,y:0,scale:1};
    page.drawSvgPath(shape.d,{x:left+at.x,y:page.getHeight()-top-at.y,scale:at.scale,color:shape.fill?colour(shape.fill):undefined,borderColor:shape.stroke?colour(shape.stroke):undefined,borderWidth:shape.stroke?shape.width??1:0,borderLineCap:shape.cap?LineCapStyle.Round:undefined});
  }
}
function drawWatermark(doc:PDFDocument,page:PDFPage,site:Address,label:string){
  const top=page.getHeight()-A4.margin-A4.footer,width=page.getWidth()-2*A4.margin,mark=slimWatermark(width,site,label);
  drawShapes(page,mark.shapes,A4.margin,top);
  if(mark.link){
    const {x,y,width:w,height:h,url}=mark.link,bottom=page.getHeight()-top-y-h;
    const annotation=doc.context.register(doc.context.obj({Type:'Annot',Subtype:'Link',Rect:[A4.margin+x,bottom,A4.margin+x+w,bottom+h],Border:[0,0,0],A:{Type:'Action',S:'URI',URI:PDFString.of(url)}}));
    page.node.addAnnot(annotation);
  }
}
function describe(doc:PDFDocument,title:string,subject:string){
  doc.setTitle(title,{showInWindowTitleBar:true});doc.setSubject(subject);doc.setCreator('Rootnest');doc.setProducer('Rootnest');doc.setKeywords(['Rootnest','printable lesson']);
  doc.catalog.set(PDFName.of('Lang'),PDFString.of('en'));
}

// pdf-lib reads JPEG markers from the start of the underlying ArrayBuffer, so a pooled
// Buffer (non-zero byteOffset, common for small images in the server runtime) fails. Copy it.
export function ownBytes(bytes:Buffer){return new Uint8Array(bytes);}
// Lesson PDF: one A4 page per lesson page, artwork embedded at up to 300 DPI.
export async function renderLessonPdf(pages:SourcePage[],meta:{title:string},site:Address){
  const doc=await PDFDocument.create();describe(doc,meta.title,`A printable Rootnest lesson · ${site.address}`);
  for(const [index,source] of pages.entries()){
    const sheet=layoutSheet(source.width,source.height),target=300/72;
    const w=Math.min(source.width,Math.round(sheet.placed.width*target)),h=Math.min(source.height,Math.round(sheet.placed.height*target));
    const jpeg=await sharp(source.image).resize(w,h,{fit:'fill'}).flatten({background:'#ffffff'}).jpeg({quality:90,chromaSubsampling:'4:4:4'}).toBuffer();
    const page=doc.addPage([sheet.width,sheet.height]),image=await doc.embedJpg(ownBytes(jpeg));
    page.drawImage(image,{x:sheet.placed.x,y:sheet.height-sheet.placed.y-sheet.placed.height,width:sheet.placed.width,height:sheet.placed.height});
    drawWatermark(doc,page,site,pageLabel(index,pages.length));
  }
  return Buffer.from(await doc.save());
}

export type Guide={title:string;ageMin:number;ageMax:number;objectives:string[];prerequisites:string[];parentGuidance:string;answers:string[]};
// Standard fonts are WinAnsi only; replace anything else so a download never fails.
function encodable(font:PDFFont,value:string){
  return [...value.replace(/\t/g,' ')].map(character=>{try{font.encodeText(character);return character;}catch{return '?';}}).join('');
}
function wrap(font:PDFFont,value:string,size:number,width:number){
  const lines:string[]=[];
  for(const paragraph of value.split(/\r?\n/)){
    let line='';
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
      const next=line?`${line} ${word}`:word;
      if(font.widthOfTextAtSize(next,size)<=width||!line){line=next;continue;}
      lines.push(line);line=word;
    }
    lines.push(line);
  }
  return lines;
}
// Parent guide: kept separate from the child's pages, with selectable text.
export async function renderGuidePdf(guide:Guide,site:Address){
  const doc=await PDFDocument.create();describe(doc,`${guide.title} — parent guide`,`Parent guidance and answers · ${site.address}`);
  const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const width=A4.width-2*guideMargin,bottom=guideMargin;let page=doc.addPage([A4.width,A4.height]),y=A4.height-guideMargin;
  const pages=[page];
  function ensure(height:number){if(y-height<bottom){page=doc.addPage([A4.width,A4.height]);pages.push(page);y=A4.height-guideMargin;}}
  function write(value:string,font:PDFFont,size:number,colourHex:string=BRAND.ink,indent=0,after=4){
    for(const line of wrap(font,encodable(font,value),size,width-indent)){ensure(size*1.4);y-=size*1.4;page.drawText(line,{x:guideMargin+indent,y,size,font,color:colour(colourHex)});}
    y-=after;
  }
  function list(heading:string,items:string[]){
    const values=items.map(item=>item.trim()).filter(Boolean);if(!values.length)return;
    ensure(40);y-=8;write(heading,bold,12,BRAND.blue,0,2);
    values.forEach((item,index)=>write(`${index+1}. ${item}`,regular,10.5,BRAND.ink,10,2));
  }
  write('Parent guide',bold,10,BRAND.muted,0,2);
  write(guide.title,bold,20,BRAND.ink,0,2);
  write(`Ages ${guide.ageMin}–${guide.ageMax} · Keep this sheet with you; the child's pages are separate.`,regular,10,BRAND.muted,0,6);
  list('Learning goals',guide.objectives);
  list('What to know first',guide.prerequisites);
  if(guide.parentGuidance.trim()){ensure(40);y-=8;write('How to teach it',bold,12,BRAND.blue,0,2);write(guide.parentGuidance.trim(),regular,10.5);}
  // Each question in bold, its short answer on the line below.
  const answers=guide.answers.map(item=>item.trim()).filter(Boolean);
  if(answers.length){ensure(40);y-=8;write('Answers and discussion notes',bold,12,BRAND.blue,0,2);
    answers.forEach((item,index)=>{const {question,answer}=splitAnswer(item);
      if(question){write(`${index+1}. ${question}`,bold,10.5,BRAND.ink,10,0);if(answer)write(answer,regular,10.5,BRAND.ink,22,3);}
      else write(`${index+1}. ${answer}`,regular,10.5,BRAND.ink,10,2);});}
  pages.forEach((item,index)=>drawWatermark(doc,item,site,pageLabel(index,pages.length)));
  return Buffer.from(await doc.save());
}

export type PrintWarning={page:number;kind:'resolution'|'fit'|'contrast'|'duplex';severity:'notice'|'warning';message:string};
// Advisory checks from the actual artwork; they never block saving.
export async function printChecks(pages:SourcePage[]){
  const warnings:PrintWarning[]=[];
  for(const [index,source] of pages.entries()){
    const sheet=layoutSheet(source.width,source.height),page=index+1;
    const dpi=Math.round(source.width/(sheet.placed.width/72));
    if(dpi<100)warnings.push({page,kind:'resolution',severity:'warning',message:`Page ${page} will print at about ${dpi} DPI and may look blurry. Use an image at least ${Math.ceil(sheet.box.width/72*150)} pixels wide.`});
    else if(dpi<150)warnings.push({page,kind:'resolution',severity:'notice',message:`Page ${page} will print at about ${dpi} DPI. Small text may look soft.`});
    const fill=sheet.placed.width*sheet.placed.height/(sheet.box.width*sheet.box.height);
    if(fill<0.8)warnings.push({page,kind:'fit',severity:'notice',message:`Page ${page} fills ${Math.round(fill*100)}% of the printable area because its shape differs from A4. Nothing is cropped.`});
    const stats=await sharp(source.image).greyscale().stats();
    if(stats.channels[0].stdev<24)warnings.push({page,kind:'contrast',severity:'warning',message:`Page ${page} has low contrast in black and white. Check it is readable on a greyscale printer.`});
  }
  if(pages.length===2&&(pages[0].width>pages[0].height)!==(pages[1].width>pages[1].height))warnings.push({page:2,kind:'duplex',severity:'notice',message:'The pages have different orientations. When printing double-sided, check the back is not upside down.'});
  return warnings;
}
