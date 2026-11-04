import Link from 'next/link';
import {BookOpen,Route} from 'lucide-react';
export type ResourceTab={kind:'lesson'|'path';href:string;count:number;current:boolean};
// The main switch between lessons and learning paths, in Explore and My Library.
export function ResourceTabs({tabs,id}:{tabs:ResourceTab[];id?:string}){
  return <nav id={id} className="resource-switch" aria-label="Lessons or learning paths">{tabs.map(tab=>{const Icon=tab.kind==='path'?Route:BookOpen;return <Link key={tab.kind} href={tab.href} scroll={false} aria-current={tab.current?'page':undefined}><Icon size={24} aria-hidden="true"/><span>{tab.kind==='path'?'Learning paths':'Lessons'}</span><span className="resource-switch-count">{tab.count}</span></Link>;})}</nav>;
}
