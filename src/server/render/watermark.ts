import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import fontkit from '@pdf-lib/fontkit';

// Shapes use points in a local box whose origin is the top-left corner, y pointing down.
// The same shapes become SVG for raster sheets and vector paths in PDFs, so both match.
export type Shape={d:string;fill?:string;stroke?:string;width?:number;cap?:'round';at?:{x:number;y:number;scale:number}};
export type Address={address:string;url:string};
export type Watermark={shapes:Shape[];height:number;link?:{x:number;y:number;width:number;height:number;url:string}};
export const BRAND={blue:'#4057d6',ink:'#2b304b',sun:'#ffe596',peach:'#e99c68',line:'#e6e5ef',muted:'#64657a'} as const;
export const FOOTER_HEIGHT=34;

type Face=ReturnType<typeof fontkit.create>;
// The bundled typings omit Path#transform, which fontkit provides at runtime.
type TransformablePath={transform(a:number,b:number,c:number,d:number,e:number,f:number):{toSVG():string}};
const faces:Partial<Record<'body'|'brand',Face>>={};
function face(name:'body'|'brand'){
  // Bundled OFL fonts keep output identical on hosts without installed fonts.
  const file=name==='body'?'dm-sans-latin-standard-normal.woff2':'bricolage-grotesque-latin-standard-normal.woff2';
  return faces[name]??=fontkit.create(readFileSync(resolve(process.cwd(),'assets/render/fonts',file)));
}
export function textWidth(text:string,name:'body'|'brand',size:number){const font=face(name);return font.layout(text).advanceWidth*size/font.unitsPerEm;}
function text(value:string,name:'body'|'brand',size:number,x:number,baseline:number,fill:string):Shape{
  const font=face(name),scale=size/font.unitsPerEm,run=font.layout(value),parts:string[]=[];let pen=0;
  run.glyphs.forEach((glyph,index)=>{
    const position=run.positions[index];
    // Font units are y-up; flip into the y-down local box.
    parts.push((glyph.path as unknown as TransformablePath).transform(scale,0,0,-scale,x+(pen+position.xOffset)*scale,baseline-position.yOffset*scale).toSVG());
    pen+=position.xAdvance;
  });
  return {d:parts.join(''),fill};
}

// public/icon.svg on its 64-unit grid.
const icon:Shape[]=[
  {d:'M18 0H46A18 18 0 0 1 64 18V46A18 18 0 0 1 46 64H18A18 18 0 0 1 0 46V18A18 18 0 0 1 18 0Z',fill:BRAND.blue},
  {d:'M10 20C18 16 25 17 32 22C39 17 46 16 54 20V51C46 48 39 48 32 52C25 48 18 48 10 51Z',fill:BRAND.sun,stroke:'#ffffff',width:2},
  {d:'M32 23V52',stroke:BRAND.blue,width:3},
  {d:'M32 6L33 11M46 8L42 12M19 8L23 12',stroke:BRAND.sun,width:3,cap:'round'}
];
export function iconAt(x:number,y:number,size:number):Shape[]{return icon.map(shape=>({...shape,at:{x,y,scale:size/64}}));}

// One slim line for A4 sheets, in the page's bottom margin: the artwork gets the room, and
// the branding sits beside it rather than over it. Same layout as the footer band below.
export const SLIM_HEIGHT=12;
export function slimWatermark(width:number,site:Address,label=''):Watermark{
  const iconSize=11,brandSize=9.5,size=7.5,baseline=9.5,markX=iconSize+4;
  const shapes:Shape[]=[...iconAt(0,0.5,iconSize),text('rootnest','brand',brandSize,markX,baseline,BRAND.blue),text('.','brand',brandSize,markX+textWidth('rootnest','brand',brandSize),baseline,BRAND.peach)];
  const lead='Free printable lessons at ',promoWidth=textWidth(lead+site.address,'body',size),promoX=width-promoWidth;
  shapes.push(text(lead,'body',size,promoX,baseline,BRAND.ink),text(site.address,'body',size,promoX+textWidth(lead,'body',size),baseline,BRAND.blue));
  if(label)shapes.push(text(label,'body',size,(width-textWidth(label,'body',size))/2,baseline,BRAND.muted));
  return {shapes,height:SLIM_HEIGHT,link:site.url?{x:promoX,y:0,width:promoWidth,height:SLIM_HEIGHT,url:site.url}:undefined};
}
// Footer band for public thumbnails: icon and wordmark on the left, the promotional address on the right.
export function watermark(width:number,site:Address,label=''):Watermark{
  const top=8,iconSize=20,markX=iconSize+6,baseline=top+15;
  const shapes:Shape[]=[{d:`M0 0.5H${width}`,stroke:BRAND.line,width:1},...iconAt(0,top,iconSize)];
  shapes.push(text('rootnest','brand',15,markX,baseline,BRAND.blue),text('.','brand',15,markX+textWidth('rootnest','brand',15),baseline,BRAND.peach));
  const lead='Free printable lessons at ',size=9.5,promoWidth=textWidth(lead+site.address,'body',size),promoX=width-promoWidth;
  shapes.push(text(lead,'body',size,promoX,top+13.5,BRAND.ink),text(site.address,'body',size,promoX+textWidth(lead,'body',size),top+13.5,BRAND.blue));
  if(label)shapes.push(text(label,'body',8,(width-textWidth(label,'body',8))/2,top+13,BRAND.muted));
  return {shapes,height:FOOTER_HEIGHT,link:site.url?{x:promoX,y:top,width:promoWidth,height:iconSize,url:site.url}:undefined};
}
export function shapesToSvg(shapes:Shape[]){
  return shapes.map(shape=>{
    const paint=`fill="${shape.fill??'none'}"${shape.stroke?` stroke="${shape.stroke}" stroke-width="${shape.width??1}"`:''}${shape.cap?` stroke-linecap="${shape.cap}"`:''} stroke-linejoin="round"`;
    const path=`<path d="${shape.d}" ${paint}/>`;
    return shape.at?`<g transform="translate(${shape.at.x} ${shape.at.y}) scale(${shape.at.scale})">${path}</g>`:path;
  }).join('');
}
