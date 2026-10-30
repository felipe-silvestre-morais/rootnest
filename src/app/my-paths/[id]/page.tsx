import {notFound} from 'next/navigation';
import {uuidPattern} from '@/features/authoring/document';
import {requireParent} from '@/server/auth/session';
import {lessonOptions,myPath} from '@/server/paths/parent';
import {getPool} from '@/server/db/client';
import {ParentPathEditor} from '@/components/paths/parent-path-editor';
export const metadata={title:'My path',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function MyPathPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{notice?:string;adapted?:string}>}){
  const {id}=await params;if(!uuidPattern.test(id))notFound();
  const parent=await requireParent(),[path,options]=await Promise.all([myPath(getPool(),parent.id,id),lessonOptions(getPool(),parent.id)]);if(!path)notFound();
  const query=await searchParams,notice=query.adapted?'adapted':query.notice??'';
  // A new key after each save or sharing change remounts the editor on fresh server data.
  return <ParentPathEditor key={`${path.revisionId}:${path.share.shared}:${notice}`} path={path} options={options} actorId={parent.id} notice={notice}/>;
}
