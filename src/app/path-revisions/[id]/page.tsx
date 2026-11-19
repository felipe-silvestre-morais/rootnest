import {notFound} from 'next/navigation';
import {uuidPattern} from '@/features/authoring/document';
import {publicPath,readablePath,relatedPaths} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
import {currentParent} from '@/server/auth/session';
import {PathDetail} from '@/components/paths/path-detail';
import {communityFor} from '@/server/community/service';
import {pathForViewer} from '@/server/access/viewer';
export const dynamic='force-dynamic';export const metadata={title:'Your saved learning path',robots:{index:false,follow:false}};
export default async function SavedPath({params}:{params:Promise<{id:string}>}){const {id}=await params;if(!uuidPattern.test(id))notFound();const parent=await currentParent();const path=await readablePath(getPool(),parent?.id??'',id);if(!path)notFound();const [community,related,current,access]=await Promise.all([communityFor(getPool(),parent?.id??null,'path',path.pathId),relatedPaths(getPool(),path),publicPath(getPool(),path.pathId),pathForViewer(getPool(),parent?.id??null,path)]);return <PathDetail path={path} community={community} related={related} shared={!!current} access={access}/>;}
