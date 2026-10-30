import {notFound} from 'next/navigation';
import {uuidPattern} from '@/features/authoring/document';
import {readablePath} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
import {currentParent} from '@/server/auth/session';
import {PathDetail} from '@/components/paths/path-detail';
import {communityFor} from '@/server/community/service';
export const dynamic='force-dynamic';export const metadata={title:'Your saved learning path',robots:{index:false,follow:false}};
export default async function SavedPath({params}:{params:Promise<{id:string}>}){const {id}=await params;if(!uuidPattern.test(id))notFound();const parent=await currentParent();const path=await readablePath(getPool(),parent?.id??'',id);if(!path)notFound();const community=await communityFor(getPool(),parent?.id??null,'path',path.pathId);return <PathDetail path={path} community={community}/>;}
