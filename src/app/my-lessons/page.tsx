import Link from 'next/link';
import {BookOpen,Plus} from 'lucide-react';
import {requireParent} from '@/server/auth/session';
import {contributionLabels,myLessons} from '@/server/contributions/service';
import {getPool} from '@/server/db/client';
import {lessonPath} from '@/features/catalogue/filters';
import {ButtonLink} from '@/components/ui/button';
import {DeleteContribution} from '@/components/studio/delete-contribution';
export const metadata={title:'My lessons',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
// Spec 20: a parent's own lessons and where each stands in editorial review.
export default async function MyLessonsPage(){
  const parent=await requireParent(),lessons=await myLessons(getPool(),parent.id);
  return <div className="container library-page"><header className="library-heading"><h1>Lessons you made</h1><p>Make a lesson, submit it, and a Rootnest editor will review it. Approved lessons appear in Explore for every family.</p></header>
    <nav className="resource-tabs" aria-label="Library sections"><Link href="/library">Saved</Link><Link href="/my-paths">My paths</Link><Link href="/my-lessons" aria-current="page">My lessons<span>{lessons.length}</span></Link></nav>
    <div className="my-paths-actions"><ButtonLink href="/my-lessons/new"><Plus size={17} aria-hidden="true"/>Make a lesson</ButtonLink><Link className="text-link" href="/contribution-terms">How sharing lessons works</Link><Link className="text-link" href="/account#creator-name">Choose a creator name</Link></div>
    {lessons.length?<ul className="library-list">{lessons.map(lesson=><li key={lesson.lessonId} className="library-item"><span className="library-resource-icon"><BookOpen size={30} aria-hidden="true"/></span>
      <div className="library-item-copy"><p className={`contribution-status is-${lesson.status}`}>{contributionLabels[lesson.status]}</p><h2><Link href={`/my-lessons/${lesson.revisionId}`}>{lesson.title}</Link></h2>
        <p>Revision {lesson.revisionNumber}{lesson.published&&lesson.status!=='published'?' · an earlier revision is published':''}</p>
        {lesson.reason&&<p className="contribution-reason"><strong>From the editor:</strong> {lesson.reason}</p>}</div>
      <div className="library-item-actions"><Link className="button button-secondary" href={`/my-lessons/${lesson.revisionId}`}>Open<span className="sr-only"> {lesson.title}</span></Link>{lesson.publicRevisionId&&<Link className="text-link" href={lessonPath(lesson.title,lesson.lessonId)}>See it in Explore</Link>}{!lesson.published&&!['approved','retired','withdrawn'].includes(lesson.status)&&<DeleteContribution revisionId={lesson.revisionId} title={lesson.title}/>}</div></li>)}</ul>
    :<section className="library-empty"><BookOpen size={38} aria-hidden="true"/><h2>Share something you made</h2><p>Upload one or two complete A4 page images, add learning goals and a few tips for parents, then submit it for review.</p><Link className="button button-primary" href="/my-lessons/new">Make a lesson</Link></section>}
  </div>;
}
