import Link from 'next/link';
import {BarChart3,BookOpenCheck,ClipboardCheck,Flag,Newspaper,PartyPopper,PenTool,Route,Shapes,Sparkles} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
import {adminOverview} from '@/server/admin/overview';
import {getPool} from '@/server/db/client';
import {occasions} from '@/features/occasions/registry';
export const metadata={title:'Admin control centre',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
type Tool={href:string;title:string;text:string;icon:LucideIcon;badge?:string;adminOnly?:boolean};
// Staff home: every admin tool in one place, kept apart from the parent pages.
export default async function AdminHome(){
  const actor=await requireReviewer(),admin=actor.role==='admin',o=await adminOverview(getPool(),actor.id);
  const count=(n:number,one:string,many:string)=>n?`${n} ${n===1?one:many}`:undefined;
  const groups:{title:string;tools:Tool[]}[]=[
    {title:'Needs attention',tools:[
      {href:'/admin/review',title:'Editorial review',text:'Check submitted lessons, including lessons from parents, and approve, publish or withdraw them.',icon:ClipboardCheck,badge:count(o.pendingReviews,'waiting','waiting')},
      {href:'/admin/moderation',title:'Moderation',text:'Comments held for a check, and problems parents reported.',icon:Flag,badge:count(o.heldComments+o.openReports,'item','items')}]},
    {title:'Content',tools:[
      {href:'/admin/lessons',title:'Lesson Studio',text:'Create and refine Rootnest lessons and their page images.',icon:PenTool,adminOnly:true},
      {href:'/admin/subjects',title:'Subjects',text:'Add subjects and topics, and decide what parents suggest.',icon:Shapes,badge:count(o.openSuggestions,'suggestion','suggestions'),adminOnly:true},
      {href:'/admin/paths',title:'Path workshop',text:'Arrange reviewed lessons into curated learning paths.',icon:Route,badge:count(o.curatedDrafts,'draft','drafts')},
      {href:'/admin/blog',title:'Blog',text:'Write posts for families about new lessons, paths and features, with pictures and lesson cards.',icon:Newspaper},
      {href:'/admin/ai',title:'AI lesson pilot',text:'Generate draft lessons with AI, trace how they were made and evaluate them.',icon:Sparkles,adminOnly:true}]},
    {title:'Running the beta',tools:[
      {href:'/admin/beta',title:'Beta readiness',text:'Catalogue coverage by age and subject, open items and anonymous daily totals.',icon:BarChart3},
      {href:'/admin/occasions',title:'Site theme',text:'Dress the site up for an occasion such as Christmas, or turn the theme off.',icon:PartyPopper,badge:o.occasion==='none'?undefined:occasions[o.occasion].label+' on',adminOnly:true}]},
  ];
  return <div className="container admin-home">
    <header className="admin-home-heading"><span className="studio-book" aria-hidden="true"><BookOpenCheck size={38}/></span><div><p className="section-kicker">Rootnest admin</p><h1>Control centre</h1><p>Signed in as {actor.name} · {admin?'Administrator':'Moderator'}. Families never see these pages.</p></div></header>
    <dl className="admin-stats"><div><dt>Waiting for review</dt><dd>{o.pendingReviews}{o.pendingFromParents?<small> ({o.pendingFromParents} from parents)</small>:null}</dd></div><div><dt>Held comments</dt><dd>{o.heldComments}</dd></div><div><dt>Open reports</dt><dd>{o.openReports}</dd></div><div><dt>Published lessons</dt><dd>{o.publishedLessons}</dd></div><div><dt>Published paths</dt><dd>{o.publishedPaths}</dd></div></dl>
    {groups.map(group=>{const tools=group.tools.filter(tool=>admin||!tool.adminOnly);return tools.length?<section key={group.title} className="admin-group" aria-labelledby={`admin-${group.title}`}><h2 id={`admin-${group.title}`}>{group.title}</h2>
      <ul className="admin-tools">{tools.map(tool=><li key={tool.href}><Link href={tool.href} className="admin-tool"><span className="admin-tool-icon" aria-hidden="true"><tool.icon size={24}/></span><span className="admin-tool-copy"><strong>{tool.title}</strong>{tool.badge&&<span className="admin-badge">{tool.badge}</span>}<span>{tool.text}</span></span></Link></li>)}</ul></section>:null;})}
  </div>;
}
