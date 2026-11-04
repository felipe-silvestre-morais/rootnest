import Link from 'next/link';
import type {ReactNode} from 'react';
import type {LucideIcon} from 'lucide-react';
// The selected tab of My Library: lessons or learning paths, with an optional note and action above the grid.
export function Shelf({id,title,action,note,children}:{id:string;title:string;action?:ReactNode;note?:ReactNode;children:ReactNode}){
  return <section id={id} className="library-shelf" aria-labelledby={`${id}-title`}><h2 id={`${id}-title`} className="sr-only">{title}</h2>{(note||action)&&<div className="library-shelf-heading">{note}{action}</div>}{children}</section>;
}
export function ShelfEmpty({icon:Icon,title,text,href,label}:{icon:LucideIcon;title:string;text:string;href:string;label:string}){
  return <div className="library-shelf-empty"><Icon size={30} aria-hidden="true"/><div><h3>{title}</h3><p>{text}</p></div><Link className="button button-secondary" href={href}>{label}</Link></div>;
}
// For something that can't be shown as a full card, such as a lesson or path that is no longer available.
export function ShelfCardMissing({icon:Icon,title,text,href,children}:{icon:LucideIcon;title:string;text:string;href?:string;children?:ReactNode}){
  return <article className="library-shelf-missing"><Icon size={30} aria-hidden="true"/><h3>{href?<Link href={href}>{title}</Link>:title}</h3><p>{text}</p>{children}</article>;
}
