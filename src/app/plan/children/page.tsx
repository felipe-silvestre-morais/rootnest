import Link from 'next/link';
import {requireParent} from '@/server/auth/session';
import {listChildren} from '@/server/plans/service';
import {getPool} from '@/server/db/client';
import {childProfilesEnabled} from '@/config/site';
import {ChildManager} from '@/components/plans/child-form';
export const metadata={title:'Your children',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function ChildrenPage(){
  const parent=await requireParent(),children=await listChildren(getPool(),parent.id);
  return <div className="container library-page"><Link className="back-link" href="/plan">← My Plan</Link><header className="library-heading"><h1>Your children</h1><p>Each child has a nickname, a learning age and a card colour, nothing more. Only you can see them.</p></header>
    {!children.length&&<p className="form-notice">No children yet.</p>}<ChildManager items={children} enabled={childProfilesEnabled()}/></div>;
}
