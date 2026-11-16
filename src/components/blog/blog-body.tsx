import type {ReactNode} from 'react';
import Link from 'next/link';
import {parseBody,type Inline} from '@/features/blog/format';
import styles from './blog.module.css';

function InlineText({parts}:{parts:Inline[]}){
  return <>{parts.map((part,index)=>{
    switch(part.type){
      case 'text':return <span key={index}>{part.text}</span>;
      case 'strong':return <strong key={index}><InlineText parts={part.children}/></strong>;
      case 'em':return <em key={index}><InlineText parts={part.children}/></em>;
      case 'link':return part.href.startsWith('/')?<Link key={index} href={part.href}><InlineText parts={part.children}/></Link>
        :<a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow"><InlineText parts={part.children}/></a>;
    }
  })}</>;
}
// A post's body as React elements. `picture` draws each picture and `card` each lesson or path placed in the text;
// the editor's preview passes its own. A card with nothing to show (no longer public) is left out.
export function BlogBody({body,picture,card}:{body:string;picture:(assetId:string,alt:string)=>ReactNode;card?:(kind:'lesson'|'path',id:string)=>ReactNode}){
  const blocks=parseBody(body);
  return <div className={styles.prose}>{blocks.map((block,index)=>{
    switch(block.type){
      case 'p':return <p key={index}><InlineText parts={block.inline}/></p>;
      case 'h2':return <h2 key={index}><InlineText parts={block.inline}/></h2>;
      case 'h3':return <h3 key={index}><InlineText parts={block.inline}/></h3>;
      case 'quote':return <blockquote key={index}><p><InlineText parts={block.inline}/></p></blockquote>;
      case 'ul':return <ul key={index}>{block.items.map((item,i)=><li key={i}><InlineText parts={item}/></li>)}</ul>;
      case 'ol':return <ol key={index}>{block.items.map((item,i)=><li key={i}><InlineText parts={item}/></li>)}</ol>;
      case 'hr':return <hr key={index}/>;
      case 'card':{const shown=card?.(block.kind,block.id);return shown?<div key={index} className={styles.inlineCard}>{shown}</div>:null;}
      case 'image':return <figure key={index}>{picture(block.assetId,block.alt)}{block.caption&&<figcaption>{block.caption}</figcaption>}</figure>;
    }
  })}</div>;
}
