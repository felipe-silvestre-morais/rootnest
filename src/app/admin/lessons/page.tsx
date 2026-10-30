import Link from 'next/link';
import {BookOpen,ClipboardCheck,Plus,Sparkles} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {listLessons} from '@/server/authoring/service';
import {getPool} from '@/server/db/client';
import {ButtonLink} from '@/components/ui/button';
export const metadata={title:'Lesson Studio'};
export const dynamic='force-dynamic';
export default async function StudioPage(){
  const actor=await requireAdmin(),lessons=await listLessons(getPool(),actor.id);
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>The Lesson Studio</h1><p>A space for small lessons and big discoveries. Drafts stay private.</p></div><span className="studio-book"><BookOpen size={44} aria-hidden="true"/></span></header><div className="studio-list-heading"><h2>Your lesson workshop</h2><div className="studio-list-actions"><ButtonLink href="/admin/review" variant="secondary"><ClipboardCheck size={18} aria-hidden="true"/>Review queue</ButtonLink><ButtonLink href="/admin/ai" variant="secondary"><Sparkles size={18} aria-hidden="true"/>AI pilot</ButtonLink><ButtonLink href="/admin/lessons/new"><Plus size={18} aria-hidden="true"/>Create a lesson</ButtonLink></div></div>
    {lessons.length===0?<section className="studio-section studio-empty"><h2>What will you discover together?</h2><p>Start with a clear idea, add an activity and bring it to life with an illustration.</p><ButtonLink href="/admin/lessons/new">Create a lesson</ButtonLink></section>:<ul className="studio-lesson-list">{lessons.map(lesson=><li key={lesson.id}><div className="lesson-notebook-icon"><BookOpen size={25} aria-hidden="true"/></div><div><span className="studio-lesson-meta">{lesson.subject} · Ages {lesson.age_min}–{lesson.age_max}</span><h3><Link href={`/admin/lessons/${lesson.id}`}>{lesson.title}</Link></h3><p>Revision {lesson.revision_number} · {lesson.status}</p></div><Link className="text-link" href={`/admin/lessons/${lesson.id}`}>Open <span className="sr-only">{lesson.title}, revision {lesson.revision_number}</span>→</Link></li>)}</ul>}
    <p className="studio-help">Showing the latest 100 revisions. Drafts stay private; editorial review and publication come in a later milestone.</p></div>;
}
