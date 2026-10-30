import {requireParent} from '@/server/auth/session';
import {lessonOptions} from '@/server/paths/parent';
import {getPool} from '@/server/db/client';
import {ParentPathEditor} from '@/components/paths/parent-path-editor';
export const metadata={title:'Make a learning path',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function NewPathPage(){const parent=await requireParent(),options=await lessonOptions(getPool(),parent.id);return <ParentPathEditor path={null} options={options} actorId={parent.id}/>;}
