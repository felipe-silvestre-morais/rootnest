import Link from 'next/link';
import {currentParent} from '@/server/auth/session';
import {myPlan} from '@/server/plans/service';
import {getLibrary} from '@/server/library/service';
import {shelfCards} from '@/server/library/shelves';
import {myLessons} from '@/server/contributions/service';
import {myPaths} from '@/server/paths/parent';
import {getPool} from '@/server/db/client';
import {dayKey} from '@/features/plans/calendar';
import {PlanBoard} from '@/components/plans/plan-board';
import type {ShelfItem} from '@/components/plans/plan-shelf';
export const metadata={title:'My Plan',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
// Saved and self-made lessons and paths, as cards the calendar can take.
async function shelfFor(parent:string):Promise<ShelfItem[]>{
  const pool=getPool(),[saved,lessons,paths]=await Promise.all([getLibrary(pool,parent),myLessons(pool,parent),myPaths(pool,parent)]);
  const open=saved.filter(item=>item.state!=='unavailable'),made=lessons.filter(lesson=>lesson.status!=='withdrawn'),revisions=(kind:string)=>open.filter(item=>item.kind===kind).map(item=>item.revisionId);
  const cards=await shelfCards(pool,parent,[...revisions('lesson'),...made.map(lesson=>lesson.revisionId)],[...revisions('path'),...paths.map(path=>path.revisionId)]);
  const shelf:ShelfItem[]=[];
  for(const item of open){const lesson=cards.lessons[item.revisionId],path=cards.paths[item.revisionId];if(item.kind==='lesson'&&lesson)shelf.push({source:'saved',kind:'lesson',revisionId:item.revisionId,identityId:lesson.lessonId,title:lesson.title,lesson});if(item.kind==='path'&&path)shelf.push({source:'saved',kind:'path',revisionId:item.revisionId,identityId:path.pathId,title:path.title,path});}
  for(const item of made){const lesson=cards.lessons[item.revisionId];if(lesson)shelf.push({source:'made',kind:'lesson',revisionId:item.revisionId,identityId:item.lessonId,title:item.title,lesson,href:`/my-lessons/${item.revisionId}`});}
  for(const item of paths){const path=cards.paths[item.revisionId];if(path)shelf.push({source:'made',kind:'path',revisionId:item.revisionId,identityId:item.pathId,title:item.title,path,href:`/my-paths/${item.pathId}`});}
  return shelf;
}
export default async function PlanPage(){
  const parent=await currentParent();
  const intro=<header className="library-heading plan-heading"><h1>My Plan</h1><p>Put lessons on the days that suit your family.</p></header>;
  if(!parent)return <div className="container library-page">{intro}<section className="library-empty"><h2>Sign in to make a plan</h2><p>My Plan lives in your parent account, so only you can see it.</p><Link className="button button-primary" href="/sign-in?next=/plan">Sign in</Link><Link className="text-link" href="/explore">Explore lessons</Link></section></div>;
  const [plan,shelf]=await Promise.all([myPlan(getPool(),parent.id),shelfFor(parent.id)]);
  return <div className="container library-page">{intro}<PlanBoard initial={plan} shelf={shelf} serverToday={dayKey()}/></div>;
}
