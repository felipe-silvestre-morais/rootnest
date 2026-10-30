import Link from 'next/link';
import {requireParent} from '@/server/auth/session';
import {getLibrary} from '@/server/library/service';
import {getPool} from '@/server/db/client';
import {LibraryList} from '@/components/library/library-list';
export const metadata = { title: "My Library" };
export const dynamic='force-dynamic';
export default async function LibraryPage({searchParams}:{searchParams:Promise<{type?:string}>}){const parent=await requireParent(),all=await getLibrary(getPool(),parent.id),type=(await searchParams).type;const items=all.filter(item=>!['lesson','path'].includes(type??'')||item.kind===type);return <div className="container library-page"><header className="library-heading"><h1>Your little library</h1><p>Good ideas, saved for another day. Saving keeps things handy; it does not add them to a child&apos;s plan.</p></header><nav className="resource-tabs" aria-label="Library filters">{[['','Everything'],['lesson','Lessons'],['path','Learning paths']].map(([key,label])=><Link key={key} href={`/library${key?`?type=${key}`:''}`} aria-current={(type??'')===key?'page':undefined}>{label}<span>{key?all.filter(item=>item.kind===key).length:all.length}</span></Link>)}<Link href="/my-paths">My paths</Link><Link href="/my-lessons">My lessons</Link></nav><LibraryList items={items}/></div>;}
