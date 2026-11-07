'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {BookOpenText,Cpu,Gauge,ListChecks,SlidersHorizontal} from 'lucide-react';
const tabs=[{href:'/admin/ai',label:'Overview',icon:Gauge},{href:'/admin/ai/requests',label:'Requests',icon:ListChecks},{href:'/admin/ai/models',label:'Models',icon:Cpu},{href:'/admin/ai/prompts',label:'Prompts',icon:SlidersHorizontal},{href:'/admin/ai/how',label:'How it works',icon:BookOpenText}] as const;
// The AI pilot's sections. Each is its own page, so the overview stays short.
export function AiTabs(){
  const path=usePathname();
  return <nav className="ai-tabs" aria-label="AI pilot sections">{tabs.map(({href,label,icon:Icon})=><Link key={href} href={href} aria-current={(href==='/admin/ai'?path===href:path.startsWith(href))?'page':undefined}><Icon size={17} aria-hidden="true"/>{label}</Link>)}</nav>;
}
