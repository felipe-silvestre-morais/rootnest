import Link from 'next/link';
import {Route,Search,X} from 'lucide-react';
import {AgeTiles,MadeByChoices,SubjectTiles} from '@/components/discovery-choices';
import {browsePaths} from '@/server/paths/service';
import {catalogueSubjects} from '@/server/catalogue/service';
import {getPool} from '@/server/db/client';
import {PathCard} from '@/components/paths/path-card';
import {madeBy,parseCatalogueFilters,type MadeBy} from '@/features/catalogue/filters';
export const metadata={title:'Learning paths'};export const dynamic='force-dynamic';
// The same age, subject and "made by" choices as the lessons page.
export default async function PathsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const query=await searchParams,filters=parseCatalogueFilters(query),from=madeBy(Array.isArray(query.from)?query.from[0]:query.from);
  const [paths,subjects]=await Promise.all([browsePaths(getPool(),{age:filters.age,subject:filters.subject,from,tag:filters.tag,q:filters.q}),catalogueSubjects(getPool())]);
  const href=(changes:{age?:number|null;subject?:string|null;from?:MadeBy|null;tag?:string|null;q?:string})=>{const next={age:filters.age,subject:filters.subject,from,tag:filters.tag,q:filters.q,...changes},p=new URLSearchParams();
    if(next.age)p.set('age',String(next.age));if(next.subject)p.set('subject',next.subject);if(next.from)p.set('from',next.from);if(next.tag)p.set('tag',next.tag);if(next.q)p.set('q',next.q);return `/paths${p.size?`?${p}`:''}`;};
  return <div className="container paths-page"><nav className="resource-tabs" aria-label="Explore resources"><Link href="/explore">Lessons</Link><Link href="/paths" aria-current="page">Learning paths</Link></nav>
    <header className="paths-heading"><span className="path-heading-symbol"><Route size={42} aria-hidden="true"/></span><h1>A little journey.<br/>A world to discover.</h1><p>A thoughtful order of lessons, ready for you to explore together. Some come from our editors, others are shared by parents.</p><p><Link className="text-link" href="/my-paths/new">Make your own path</Link></p></header>
    <section className="discovery-choices path-discovery" aria-label="Find a learning path">
      <form className="catalogue-search" action="/paths" method="get" role="search"><label htmlFor="paths-q">Search paths</label>
        <div className="search-row"><input id="paths-q" name="q" type="search" defaultValue={filters.q} maxLength={100} placeholder="Try “space”, “shapes” or “music”" autoComplete="off"/>{filters.age&&<input type="hidden" name="age" value={filters.age}/>}{filters.subject&&<input type="hidden" name="subject" value={filters.subject}/>}{from&&<input type="hidden" name="from" value={from}/>}{filters.tag&&<input type="hidden" name="tag" value={filters.tag}/>}<button type="submit" className="button button-primary"><Search size={17} aria-hidden="true"/>Search</button></div>
        {filters.tag&&<Link className="active-tag" href={href({tag:null})} aria-label={`Remove the tag ${filters.tag}`}>#{filters.tag}<X size={14} aria-hidden="true"/></Link>}{filters.q&&<Link className="text-link clear-search" href={href({q:''})}><X size={14} aria-hidden="true"/>Clear search for “{filters.q}”</Link>}</form>
      <AgeTiles current={filters.age} href={age=>href({age})}/>
      <SubjectTiles current={filters.subject} subjects={subjects} href={subject=>href({subject})}/>
      <MadeByChoices current={from} href={value=>href({from:value})}/>
    </section>
    <h2 className="paths-results-heading">{paths.length} {paths.length===1?'adventure':'adventures'} to explore</h2>
    {paths.length?<div className="path-grid">{paths.map(path=><PathCard key={path.pathId} path={path}/>)}</div>:<section className="library-empty"><Route size={36} aria-hidden="true"/><h2>New paths are taking shape</h2><p>Try another age or subject, or explore individual lessons while our editors prepare more paths.</p><Link className="text-link" href="/paths">Clear choices</Link><Link className="button button-primary" href="/explore">Explore lessons</Link></section>}</div>;
}
