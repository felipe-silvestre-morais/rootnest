import {notFound} from 'next/navigation';
import {requireReviewer} from '@/server/authoring/http';
import {getAdminPath,pathOptions} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
import {PathEditor} from '@/components/paths/path-editor';
import {uuidPattern} from '@/features/authoring/document';
type Query={saved?:string;published?:string;unpublished?:string;waiting?:string;stopped?:string;added?:string;duplicated?:string};
const notice=(query:Query)=>query.duplicated==='1'?'This is a new draft copy. The original path is unchanged.':query.added==='1'?'The new lessons joined the path. Families see them now.':query.waiting==='1'?'Lessons sent for review. The path publishes by itself once they are all approved.':query.stopped==='1'?'The path is no longer waiting to publish. Its lessons stay in review.':query.published==='1'?'Path published.':query.unpublished==='1'?'Path unpublished.':query.saved==='1'?'Path saved.':'';
export const dynamic='force-dynamic';export const metadata={title:'Edit learning path'};
export default async function EditPath({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<Query>}){const parent=await requireReviewer(),{id}=await params;if(!uuidPattern.test(id))notFound();const [initial,options]=await Promise.all([getAdminPath(getPool(),parent.id,id),pathOptions(getPool(),parent.id)]);return <PathEditor key={id} actorId={parent.id} canEdit={parent.role==='admin'} initial={initial} options={options} initialNotice={notice(await searchParams)}/>;}
