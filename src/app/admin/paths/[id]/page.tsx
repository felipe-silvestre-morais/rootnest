import {notFound} from 'next/navigation';
import {requireReviewer} from '@/server/authoring/http';
import {getAdminPath,pathOptions} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
import {PathEditor} from '@/components/paths/path-editor';
import {uuidPattern} from '@/features/authoring/document';
export const dynamic='force-dynamic';export const metadata={title:'Edit learning path'};
export default async function EditPath({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{saved?:string}>}){const parent=await requireReviewer(),{id}=await params;if(!uuidPattern.test(id))notFound();const [initial,options]=await Promise.all([getAdminPath(getPool(),parent.id,id),pathOptions(getPool(),parent.id)]);return <PathEditor key={id} actorId={parent.id} canEdit={parent.role==='admin'} initial={initial} options={options} initialNotice={(await searchParams).saved==='1'?'Path draft saved.':''}/>;}
