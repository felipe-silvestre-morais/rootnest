import Link from 'next/link';
import {BookOpen,LayoutGrid,Route} from 'lucide-react';
export type ResourceTab={kind:'lesson'|'all'|'path';href:string;count:number;current:boolean};
const labels={lesson:'Lessons',all:'All',path:'Learning paths'},icons={lesson:BookOpen,all:LayoutGrid,path:Route};
// The main switch between lessons and learning paths (and both together on Explore), in Explore and My Library.
// The other tabs are prefetched in full, so switching shows the list at once instead of the loading screen.
export function ResourceTabs({tabs,id}:{tabs:ResourceTab[];id?:string}){
  return <nav id={id} className="resource-switch" aria-label="Lessons or learning paths">{tabs.map(tab=>{const Icon=icons[tab.kind];return <Link key={tab.kind} href={tab.href} scroll={false} prefetch={!tab.current} aria-current={tab.current?'page':undefined}><Icon size={24} aria-hidden="true"/><span>{labels[tab.kind]}</span><span className="resource-switch-count">{tab.count}</span></Link>;})}</nav>;
}
