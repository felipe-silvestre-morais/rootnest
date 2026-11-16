import Link from 'next/link';
import {currentParent} from '@/server/auth/session';
import {mySuggestions} from '@/server/subjects/service';
import {getPool} from '@/server/db/client';
import {suggestionLabels} from '@/features/subjects/suggestions';
import {SuggestSubjectForm} from '@/components/subjects/suggest-form';
export const metadata={title:'Suggest a new subject',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function SuggestSubjectPage(){
  const parent=await currentParent(),mine=parent?await mySuggestions(getPool(),parent.id):[];
  return <div className="container library-page suggest-page"><Link className="back-link" href="/explore">← Explore</Link>
    <header className="library-heading"><h1>Suggest a new subject</h1><p>Is something missing that your family would love to learn? Tell us, and the Entrello team will consider adding it.</p></header>
    {parent?<SuggestSubjectForm/>:<section className="library-empty"><h2>Sign in to suggest a subject</h2><p>So we can let you know what we decide.</p><Link className="button button-primary" href="/sign-in?next=/suggest-subject">Sign in</Link></section>}
    {mine.length>0&&<section className="suggest-history" aria-labelledby="my-suggestions"><h2 id="my-suggestions">Your suggestions</h2><ul className="library-list">{mine.map(item=><li key={item.id} className="library-item"><div className="library-item-copy">
      <p className={`contribution-status is-${item.status==='added'?'published':item.status==='declined'?'rejected':'waiting'}`}>{suggestionLabels[item.status]}</p><h3>{item.name}</h3>
      {item.status==='added'&&item.subjectId&&<p><Link className="text-link" href={`/explore?subject=${item.subjectId}`}>{item.subjectName??item.name} in Explore</Link> · lessons appear as they are published.</p>}
      {item.decisionNote&&<p className="contribution-reason"><strong>From the Entrello team:</strong> {item.decisionNote}</p>}</div></li>)}</ul></section>}
  </div>;
}
