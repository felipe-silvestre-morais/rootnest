import Link from 'next/link';
import {Bookmark,BookOpen,PencilRuler,Plus,Route} from 'lucide-react';
import {requireParent} from '@/server/auth/session';
import {getLibrary} from '@/server/library/service';
import {shelfCards} from '@/server/library/shelves';
import {contributionLabels,myLessons} from '@/server/contributions/service';
import {myPaths,parentPathLimit} from '@/server/paths/parent';
import {getPool} from '@/server/db/client';
import {plannedKeys} from '@/server/plans/service';
import {viewerAccess} from '@/server/subscriptions/service';
import {lessonPath} from '@/features/catalogue/filters';
import {LibraryList} from '@/components/library/library-list';
import {Shelf,ShelfCardMissing,ShelfEmpty} from '@/components/library/shelf';
import {LessonCard} from '@/components/lesson-card';
import {PathCard} from '@/components/paths/path-card';
import {ResourceTabs} from '@/components/resource-tabs';
import {ButtonLink} from '@/components/ui/button';
import {DeleteContribution} from '@/components/studio/delete-contribution';
export const metadata = { title: "My Library" };
export const dynamic='force-dynamic';
export default async function LibraryPage({searchParams}:{searchParams:Promise<{section?:string;type?:string;deleted?:string}>}){
  const parent=await requireParent(),pool=getPool(),{section,type,deleted}=await searchParams,made=section==='made',showPaths=type==='path';
  const [saved,lessons,paths,inPlan,access]=await Promise.all([getLibrary(pool,parent.id),myLessons(pool,parent.id),myPaths(pool,parent.id),plannedKeys(pool,parent.id),viewerAccess(pool,parent.id)]);
  const open=saved.filter(item=>item.state!=='unavailable'),revisions=(kind:string)=>open.filter(item=>item.kind===kind).map(item=>item.revisionId);
  const cards=await (made?shelfCards(pool,parent.id,showPaths?[]:lessons.map(lesson=>lesson.revisionId),showPaths?paths.map(path=>path.revisionId):[]):shelfCards(pool,parent.id,showPaths?[]:revisions('lesson'),showPaths?revisions('path'):[]));
  const counted=(kind:string)=>made?(kind==='path'?paths.length:lessons.length):saved.filter(item=>item.kind===kind).length;
  const tabs=(['lesson','path'] as const).map(kind=>{const query=new URLSearchParams();if(made)query.set('section','made');if(kind==='path')query.set('type','path');return {kind,href:`/library${query.size?`?${query}`:''}`,count:counted(kind),current:(kind==='path')===showPaths};});
  const sections=[{href:'/library',label:'Saved',hint:'Lessons and paths you’re keeping for later',icon:Bookmark,count:saved.length,current:!made},{href:'/library?section=made',label:'Made by you',hint:'Lessons and paths you created',icon:PencilRuler,count:lessons.length+paths.length,current:made}];
  return <div className="container library-page"><header className="library-heading"><h1>Your little library</h1><p>Everything you keep and everything you make, in one place. Saving keeps things handy; it does not put them in My Plan.</p></header>
    <nav className="library-sections" aria-label="My Library sections">{sections.map(({href,label,hint,icon:Icon,count,current})=><Link key={href} href={href} aria-current={current?'page':undefined}><span className="library-section-icon"><Icon size={24} aria-hidden="true"/></span><span className="library-section-copy"><strong>{label}</strong><small>{hint}</small></span><span className="library-section-count">{count}</span></Link>)}</nav>
    <ResourceTabs tabs={tabs}/>
    {!made?<LibraryList items={saved} cards={cards} kind={showPaths?'path':'lesson'} inPlan={inPlan} premium={access.premium}/>:<>{deleted&&<p role="status" className="form-notice">Path deleted.</p>}
      {!showPaths&&<Shelf id="lessons" title="Lessons" action={lessons.length>0&&<ButtonLink href="/my-lessons/new"><Plus size={17} aria-hidden="true"/>Make a lesson</ButtonLink>} note={<p className="library-shelf-note">Submit a lesson and a Entrello editor will review it. <Link className="text-link" href="/contribution-terms">How sharing lessons works</Link> <Link className="text-link" href="/account#creator-name">Choose a creator name</Link></p>}>
        {lessons.length?<ul className="lesson-grid library-shelf-list">{lessons.map(lesson=>{const card=cards.lessons[lesson.revisionId],footer=<div className="library-shelf-footer"><p className={`contribution-status is-${lesson.status}`}>{contributionLabels[lesson.status]}</p>{lesson.reason&&<p className="contribution-reason"><strong>From the editor:</strong> {lesson.reason}</p>}<div className="library-shelf-actions">{lesson.publicRevisionId&&<Link className="text-link" href={lessonPath(lesson.title,lesson.lessonId)}>See it in Explore</Link>}{!lesson.published&&!['approved','retired','withdrawn'].includes(lesson.status)&&<DeleteContribution revisionId={lesson.revisionId} title={lesson.title}/>}</div></div>;
          return <li key={lesson.lessonId} className="library-shelf-item">{card?<LessonCard lesson={card} href={`/my-lessons/${lesson.revisionId}`} preview={card.pages>0} ribbon="Made by you">{footer}</LessonCard>:<ShelfCardMissing icon={BookOpen} title={lesson.title} href={`/my-lessons/${lesson.revisionId}`} text="Still being written.">{footer}</ShelfCardMissing>}</li>;})}</ul>
        :<ShelfEmpty icon={BookOpen} title="Share something you made" text="Upload one or two complete A4 page images, add learning goals and a few tips for parents, then submit it for review." href="/my-lessons/new" label="Make a lesson"/>}
      </Shelf>}
      {showPaths&&<Shelf id="paths" title="Learning paths" action={paths.length>0&&paths.length<parentPathLimit&&<ButtonLink href="/my-paths/new"><Plus size={17} aria-hidden="true"/>Make a new path</ButtonLink>} note={<p className="library-shelf-note">Paths stay private until you share them.{paths.length>=parentPathLimit&&` You have ${parentPathLimit} paths, the most you can keep. Delete one to make another.`}</p>}>
        {paths.length?<ul className="path-grid library-shelf-list">{paths.map(path=>{const card=cards.paths[path.revisionId],href=`/my-paths/${path.pathId}`,footer=path.adaptedFrom?<div className="library-shelf-footer"><p className="adapted-note">Adapted from “{path.adaptedFrom}”</p></div>:null;
          return <li key={path.pathId} className="library-shelf-item">{card?<PathCard path={card} href={href} ribbon={path.shared?'Shared by you':'Private to you'}>{footer}</PathCard>:<ShelfCardMissing icon={Route} title={path.title} href={href} text={`Ages ${path.ageMin}–${path.ageMax} · ${path.lessons} ${path.lessons===1?'lesson':'lessons'}`}>{footer}</ShelfCardMissing>}</li>;})}</ul>
        :<ShelfEmpty icon={Route} title="Your first path is waiting" text="Put your saved lessons in the order that suits your family." href="/my-paths/new" label="Make a new path"/>}
      </Shelf>}</>}
  </div>;
}
