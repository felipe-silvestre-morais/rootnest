import Link from 'next/link';
import {redirect} from 'next/navigation';
import {CalendarHeart} from 'lucide-react';
import {currentParent} from '@/server/auth/session';
import {listChildren} from '@/server/plans/service';
import {getPool} from '@/server/db/client';
import {childProfilesEnabled} from '@/config/site';
import {ChildForm} from '@/components/plans/child-form';
export const metadata={title:'My Plan',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function PlanPage(){
  const parent=await currentParent(),enabled=childProfilesEnabled();
  const intro=<header className="library-heading plan-heading"><span className="plan-heading-icon" aria-hidden="true"><CalendarHeart size={34}/></span><div><h1>A little learning, at your pace</h1><p>Keep a simple plan of lessons and learning paths for each child. A plan is optional: you can explore, download and save without one.</p></div></header>;
  if(!parent)return <div className="container library-page">{intro}<section className="library-empty"><h2>Sign in to make a plan</h2><p>Plans live in your parent account, so only you can see them.</p><Link className="button button-primary" href="/sign-in?next=/plan">Sign in</Link><Link className="text-link" href="/explore">Explore lessons</Link></section></div>;
  const children=await listChildren(getPool(),parent.id);if(children.length)redirect(`/plan/${children[0].id}`);
  return <div className="container library-page">{intro}
    {enabled?<section className="settings-card plan-first-child"><h2>Add your first child</h2><p>Plans belong to a child. You can add up to 8 children and change or delete them at any time.</p><ChildForm first/></section>
      :<section className="library-empty"><h2>Child plans are coming soon</h2><p>We are finishing our privacy notice for child profiles before turning them on. You can still explore, save and make your own paths.</p><Link className="button button-primary" href="/explore">Explore lessons</Link></section>}
  </div>;
}
