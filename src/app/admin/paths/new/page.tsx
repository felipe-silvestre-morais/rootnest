import {requireAdmin} from '@/server/authoring/http';
import {pathOptions} from '@/server/paths/service';
import {emptyPath} from '@/features/paths/document';
import {getPool} from '@/server/db/client';
import {PathEditor} from '@/components/paths/path-editor';
export const dynamic='force-dynamic';export const metadata={title:'Create a learning path'};
export default async function NewPath(){const parent=await requireAdmin(),options=await pathOptions(getPool(),parent.id);return <PathEditor actorId={parent.id} canEdit options={options} initial={{document:emptyPath(options.subjects[0]?.id),editVersion:0,status:'draft',visibility:'private',revisionNumber:1,history:[],events:[]}}/>;}
