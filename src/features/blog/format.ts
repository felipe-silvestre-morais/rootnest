// The blog's simple formatting: a small, safe part of Markdown that staff type and families read.
//   ## Heading         ### Smaller heading      > A quote           ---  (a divider)
//   - A bullet          1. A numbered item       **bold**  *italic*  [words](https://… or /explore)
//   ![What the picture shows](image:<id> "Optional caption")  on its own line
//   [[lesson:<id>]] or [[path:<id>]]  on its own line: that lesson or path as a card, right there
// It becomes a tree that React renders as elements, never as HTML, so nothing typed can run as code.
import {uuidPattern} from '@/features/authoring/document';

export type Inline={type:'text';text:string}|{type:'strong'|'em';children:Inline[]}|{type:'link';href:string;children:Inline[]};
export type Block=
  |{type:'p'|'h2'|'h3'|'quote';inline:Inline[]}
  |{type:'ul'|'ol';items:Inline[][]}
  |{type:'image';assetId:string;alt:string;caption:string}
  |{type:'card';kind:'lesson'|'path';id:string}
  |{type:'hr'};

const IMAGE=/^!\[([^\]]*)\]\(image:([0-9a-f-]{36})(?:\s+"([^"]*)")?\)$/i;
const CARD=/^\[\[(lesson|path):([0-9a-f-]{36})\]\]$/i;
// Links may go to Rootnest pages or to secure (or plain) web addresses and email. Anything else stays as words.
export function safeHref(href:string){
  const value=href.trim();
  if(/^\/(?!\/)[^\s]*$/.test(value))return value;
  if(/^(https?:\/\/|mailto:)[^\s<>"]+$/i.test(value))return value;
  return null;
}

// Inline marks. Unclosed marks are kept as the characters typed.
export function parseInline(text:string):Inline[]{
  const out:Inline[]=[];let plain='';
  const flush=()=>{if(plain){out.push({type:'text',text:plain});plain='';}};
  for(let i=0;i<text.length;){
    const rest=text.slice(i);
    const strong=/^\*\*(?=\S)([\s\S]*?\S)\*\*/.exec(rest);
    if(strong){flush();out.push({type:'strong',children:parseInline(strong[1])});i+=strong[0].length;continue;}
    const em=/^([*_])(?=\S)([\s\S]*?\S)\1(?![*_])/.exec(rest);
    if(em&&!(em[1]==='_'&&/\w/.test(text[i-1]??''))){flush();out.push({type:'em',children:parseInline(em[2])});i+=em[0].length;continue;}
    const link=/^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
    if(link){const href=safeHref(link[2]);if(href){flush();out.push({type:'link',href,children:parseInline(link[1])});i+=link[0].length;continue;}}
    plain+=text[i];i++;
  }
  flush();return out;
}

export function parseBody(body:string):Block[]{
  const lines=body.replace(/\r\n?/g,'\n').split('\n'),blocks:Block[]=[];
  for(let i=0;i<lines.length;){
    const line=lines[i].trim();
    if(!line){i++;continue;}
    const image=IMAGE.exec(line);
    if(image&&uuidPattern.test(image[2])){blocks.push({type:'image',alt:image[1].trim(),assetId:image[2].toLowerCase(),caption:(image[3]??'').trim()});i++;continue;}
    const card=CARD.exec(line);
    if(card&&uuidPattern.test(card[2])){blocks.push({type:'card',kind:card[1].toLowerCase() as 'lesson'|'path',id:card[2].toLowerCase()});i++;continue;}
    if(/^(-{3,}|\*{3,})$/.test(line)){blocks.push({type:'hr'});i++;continue;}
    const heading=/^(#{2,3})\s+(.+)$/.exec(line);
    if(heading){blocks.push({type:heading[1].length===2?'h2':'h3',inline:parseInline(heading[2].trim())});i++;continue;}
    if(line.startsWith('>')){
      const quoted:string[]=[];
      while(i<lines.length&&lines[i].trim().startsWith('>')){quoted.push(lines[i].trim().replace(/^>\s?/,''));i++;}
      blocks.push({type:'quote',inline:parseInline(quoted.join(' ').trim())});continue;
    }
    const listKind=/^[-*]\s+/.test(line)?'ul':/^\d+[.)]\s+/.test(line)?'ol':null;
    if(listKind){
      const marker=listKind==='ul'?/^[-*]\s+/:/^\d+[.)]\s+/,items:Inline[][]=[];
      while(i<lines.length&&marker.test(lines[i].trim())){items.push(parseInline(lines[i].trim().replace(marker,'')));i++;}
      blocks.push({type:listKind,items});continue;
    }
    // A paragraph runs until a blank line or the start of another kind of block.
    const words:string[]=[];
    while(i<lines.length){
      const next=lines[i].trim();
      if(!next||IMAGE.test(next)||CARD.test(next)||/^(#{2,3})\s|^>|^[-*]\s+|^\d+[.)]\s+|^(-{3,}|\*{3,})$/.test(next))break;
      words.push(next);i++;
    }
    blocks.push({type:'p',inline:parseInline(words.join(' '))});
  }
  return blocks;
}

// The pictures a body uses, in order and without repeats.
export function bodyImages(body:string){return [...new Set(parseBody(body).flatMap(block=>block.type==='image'?[block.assetId]:[]))];}
// The lessons and paths placed in the text, in order and without repeats.
export function bodyCards(body:string){
  const seen=new Set<string>();
  return parseBody(body).flatMap(block=>{
    if(block.type!=='card'||seen.has(`${block.kind}:${block.id}`))return [];
    seen.add(`${block.kind}:${block.id}`);return [{kind:block.kind,id:block.id}];
  });
}
// The words a reader sees, for reading time and search snippets.
export function plainText(body:string){
  const text=(inline:Inline[]):string=>inline.map(part=>part.type==='text'?part.text:text(part.children)).join('');
  return parseBody(body).map(block=>{
    switch(block.type){
      case 'ul':case 'ol':return block.items.map(text).join(' ');
      case 'image':return block.caption;
      case 'hr':case 'card':return '';
      default:return text(block.inline);
    }
  }).filter(Boolean).join('\n');
}
export function readingMinutes(body:string){const words=plainText(body).split(/\s+/).filter(Boolean).length;return Math.max(1,Math.round(words/200));}
