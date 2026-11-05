import Link from 'next/link';
import {Sparkles,Upload} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {listTopics} from '@/server/authoring/service';
import {listAssets} from '@/server/media/service';
import {pilotSettings} from '@/server/ai/service';
import {getPlannedLesson} from '@/server/paths/service';
import {uuidPattern} from '@/features/authoring/document';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {newLesson} from '@/features/authoring/document';
import {AiLessonForm} from '@/components/studio/ai-lesson-form';
import {LessonEditor} from '@/components/studio/lesson-editor';
import {UploadLessonForm} from '@/components/studio/upload-lesson-form';
export const metadata={title:'Create a lesson'};
export const dynamic='force-dynamic';
export default async function NewLessonPage({searchParams}:{searchParams:Promise<{manual?:string;planned?:string;upload?:string}>}){
  const actor=await requireAdmin(),pool=getPool(),topics=await listTopics(pool,actor.id),query=await searchParams;
  if(query.manual==='1'){const assets=await listAssets(pool,actor.id);return <LessonEditor key="new" initial={{actorId:actor.id,editVersion:0,status:'draft',frozen:false,document:newLesson()}} topics={topics} initialAssets={assets}/>;}
  const config=readAiConfig(),settings=await pilotSettings(pool,actor.id),planned=query.planned&&uuidPattern.test(query.planned)?await getPlannedLesson(pool,actor.id,query.planned):undefined,unavailable=config.problem??(!config.enabled?'AI lessons are switched off. You can still enter a lesson manually.':settings.paused?'AI lessons are paused. Resume them on the AI pilot page, or enter a lesson manually.':null);
  if(query.upload==='1')return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin/lessons">← All lessons</Link><h1>Create a lesson from pages</h1><p>Your draft stays private until you submit it for review.</p></div><span className="studio-book"><Upload size={42} aria-hidden="true"/></span></header><UploadLessonForm unavailable={unavailable}/></div>;
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin/lessons">← All lessons</Link><h1>Create a lesson with AI</h1><p>Your draft stays private until you submit it for review.</p></div><span className="studio-book"><Sparkles size={42} aria-hidden="true"/></span></header><AiLessonForm topics={topics} unavailable={unavailable} template={settings.promptTemplate} pageTwoTemplate={settings.pageTwoTemplate} planned={planned}/></div>;
}
