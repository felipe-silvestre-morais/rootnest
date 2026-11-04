'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {ChevronDown} from 'lucide-react';
// One compact filter: its label and current choice, opening a small panel of options.
// Sharing a details name means opening one closes the others.
export function FilterMenu({label,value,active,end,children}:{label:string;value:string;active:boolean;end?:boolean;children:ReactNode}){
  const menu=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const element=menu.current;if(!element)return;
    const outside=(event:PointerEvent)=>{if(element.open&&!element.contains(event.target as Node))element.open=false;};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'&&element.open){element.open=false;element.querySelector('summary')?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[]);
  return <details ref={menu} name="explore-filters" className={`filter-menu${active?' is-active':''}${end?' is-end':''}`}>
    <summary><span className="filter-menu-text"><small>{label}</small><strong>{value}</strong></span><ChevronDown size={17} aria-hidden="true"/></summary>
    <div className="filter-panel" onClick={event=>{if((event.target as HTMLElement).closest('a')&&menu.current)menu.current.open=false;}}>{children}</div>
  </details>;
}
