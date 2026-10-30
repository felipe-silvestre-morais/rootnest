import Link from 'next/link';
import {notFound} from 'next/navigation';
import {Settings2} from 'lucide-react';
import {uuidPattern} from '@/features/authoring/document';
import {requireParent} from '@/server/auth/session';
import {childPlan,listChildren} from '@/server/plans/service';
import {getPool} from '@/server/db/client';
import {PlanBoard} from '@/components/plans/plan-board';
export const metadata={title:'My Plan',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function ChildPlanPage({params,searchParams}:{params:Promise<{childId:string}>;searchParams:Promise<{added?:string}>}){
  const {childId}=await params;if(!uuidPattern.test(childId))notFound();
  const parent=await requireParent(),[children,plan]=await Promise.all([listChildren(getPool(),parent.id),childPlan(getPool(),parent.id,childId)]);if(!plan)notFound();
  const {added}=await searchParams;
  return <div className="container library-page plan-page"><header className="library-heading"><h1>My Plan</h1><p>Saving keeps ideas handy; a plan is what you would like to do next. Nothing here is marked as done or graded.</p></header>
    <nav className="resource-tabs child-tabs" aria-label="Children">{children.map(child=><Link key={child.id} href={`/plan/${child.id}`} className={`child-tab child-${child.colour}`} aria-current={child.id===childId?'page':undefined}>{child.nickname}<span>{child.entries}</span></Link>)}
      <Link href="/plan/children" className="child-tab-manage"><Settings2 size={16} aria-hidden="true"/>Children</Link></nav>
    {added&&<p role="status" className="form-notice">{plan.child.nickname} is added. Their first plan is ready.</p>}
    {/* A new key when switching child resets the board's local state. */}
    <PlanBoard key={childId} initial={plan}/>
  </div>;
}
