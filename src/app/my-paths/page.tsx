import Link from 'next/link';
import {Plus,Route} from 'lucide-react';
import {requireParent} from '@/server/auth/session';
import {myPaths,parentPathLimit} from '@/server/paths/parent';
import {getPool} from '@/server/db/client';
import {ButtonLink} from '@/components/ui/button';
export const metadata={title:'My paths',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function MyPathsPage({searchParams}:{searchParams:Promise<{deleted?:string}>}){
  const parent=await requireParent(),paths=await myPaths(getPool(),parent.id),{deleted}=await searchParams;
  return <div className="container library-page"><header className="library-heading"><h1>Paths you made</h1><p>Put lessons in an order that suits your family, or adapt one of our learning paths. Paths stay private until you share them.</p></header>
    <nav className="resource-tabs" aria-label="Library sections"><Link href="/library">Saved<span className="sr-only"> items</span></Link><Link href="/my-paths" aria-current="page">My paths<span>{paths.length}</span></Link><Link href="/my-lessons">My lessons</Link></nav>
    {deleted&&<p role="status" className="form-notice">Path deleted.</p>}
    <div className="my-paths-actions">{paths.length<parentPathLimit?<ButtonLink href="/my-paths/new"><Plus size={17} aria-hidden="true"/>Make a new path</ButtonLink>:<p className="field-help">You have {parentPathLimit} paths, the most you can keep. Delete one to make another.</p>}<Link className="text-link" href="/paths">Find a path to adapt</Link></div>
    {paths.length?<ul className="library-list">{paths.map(path=><li key={path.pathId} className="library-item"><span className="library-resource-icon is-path"><Route size={30} aria-hidden="true"/></span>
      <div className="library-item-copy"><p className="subject-label">{path.subject} · My path</p><h2><Link href={`/my-paths/${path.pathId}`}>{path.title}</Link></h2>
        <p>Ages {path.ageMin}–{path.ageMax} · {path.lessons} {path.lessons===1?'lesson':'lessons'} · About {path.minutes} min · Version {path.revisionNumber}</p>{path.adaptedFrom&&<p className="adapted-note">Adapted from “{path.adaptedFrom}”</p>}{path.shared&&<p className="path-source-badge">Shared with the community</p>}</div>
      <div className="library-item-actions"><Link className="button button-secondary" href={`/my-paths/${path.pathId}`}>Open<span className="sr-only"> {path.title}</span></Link></div></li>)}</ul>
    :<section className="library-empty"><Route size={38} aria-hidden="true"/><h2>Your first path is waiting</h2><p>Start from a blank page, or open one of our learning paths and choose <strong>Adapt this path</strong>.</p><Link className="button button-primary" href="/paths">Explore learning paths</Link></section>}
  </div>;
}
