import {cache} from 'react';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {BookOpen} from 'lucide-react';
import {creatorPage} from '@/server/creators/service';
import {currentParent} from '@/server/auth/session';
import {getPool} from '@/server/db/client';
import {lessonPath} from '@/features/catalogue/filters';
import {PathCard} from '@/components/paths/path-card';
import {HideCreator} from '@/components/community/hide-creator';
export const dynamic='force-dynamic';
const load=cache(async(slug:string)=>/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)?creatorPage(getPool(),slug):null);
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){const creator=await load((await params).slug);return creator?{title:`${creator.name} · Creator`,robots:{index:false,follow:true}}:{title:'Creator not found'};}
// Spec 20: a parent's public creator page, only when they chose a public name.
export default async function CreatorPage({params}:{params:Promise<{slug:string}>}){
  const creator=await load((await params).slug);if(!creator)notFound();
  const viewer=await currentParent(),moderator=viewer?.role==='moderator'||viewer?.role==='admin';
  return <div className="container library-page creator-page"><header className="library-heading creator-heading"><span className="child-avatar" aria-hidden="true">{creator.name.slice(0,1).toUpperCase()}</span><div><p className="subject-label">Entrello creator</p><h1>{creator.name}</h1>
    <p>A Entrello parent sharing lessons and learning paths since {new Date(creator.since).toLocaleDateString('en-GB',{month:'long',year:'numeric'})}. Every lesson here was checked by a Entrello editor.</p></div></header>
    <section aria-labelledby="creator-lessons"><h2 id="creator-lessons">Lessons</h2>{creator.lessons.length?<ul className="library-list">{creator.lessons.map(lesson=><li key={lesson.lessonId} className="library-item"><span className="library-resource-icon"><BookOpen size={30} aria-hidden="true"/></span><div className="library-item-copy"><p className="subject-label">{lesson.subject}</p><h3><Link href={lessonPath(lesson.title,lesson.lessonId)}>{lesson.title}</Link></h3><p>Ages {lesson.ageMin}–{lesson.ageMax} · About {lesson.minutes} min</p></div></li>)}</ul>:<p className="field-help">No published lessons yet.</p>}</section>
    <section aria-labelledby="creator-paths"><h2 id="creator-paths">Learning paths</h2>{creator.paths.length?<div className="path-grid">{creator.paths.map(path=><PathCard key={path.pathId} path={path}/>)}</div>:<p className="field-help">No shared learning paths yet.</p>}</section>
    {moderator&&<HideCreator slug={creator.slug}/>}
  </div>;
}
