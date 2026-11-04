import Link from 'next/link';
import {Sparkles} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {pathOptions} from '@/server/paths/service';
import {listTopics} from '@/server/authoring/service';
import {pilotSettings} from '@/server/ai/service';
import {emptyPath} from '@/features/paths/document';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {PathEditor} from '@/components/paths/path-editor';
import {AiPathForm} from '@/components/paths/ai-path-form';
export const dynamic='force-dynamic';export const metadata={title:'Create a learning path'};
export default async function NewPath({searchParams}:{searchParams:Promise<{manual?:string}>}){
  const parent=await requireAdmin(),pool=getPool();
  if((await searchParams).manual==='1'){const options=await pathOptions(pool,parent.id);return <PathEditor actorId={parent.id} canEdit options={options} initial={{document:emptyPath(options.subjects[0]?.id),planned:[],editVersion:0,status:'draft',visibility:'private',events:[]}}/>;}
  const [topics,settings]=await Promise.all([listTopics(pool,parent.id),pilotSettings(pool,parent.id)]),config=readAiConfig();
  const unavailable=config.problem??(!config.enabled?'AI is switched off. You can still build a path by hand.':settings.paused?'AI is paused. Resume it on the AI pilot page, or build a path by hand.':null);
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin/paths">← All learning paths</Link><h1>Create a learning path with AI</h1><p>The path and its lessons stay private until you publish them.</p></div><span className="studio-book"><Sparkles size={42} aria-hidden="true"/></span></header><AiPathForm topics={topics} unavailable={unavailable} template={settings.pathTemplate}/></div>;
}
