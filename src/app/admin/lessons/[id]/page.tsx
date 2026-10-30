import {notFound} from 'next/navigation';
import {requireAdmin,validId} from '@/server/authoring/http';
import {getLesson,listTopics} from '@/server/authoring/service';
import {listAssets} from '@/server/media/service';
import {getPool} from '@/server/db/client';
import {LessonEditor} from '@/components/studio/lesson-editor';
import {ContentError} from '@/features/authoring/document';
export const metadata={title:'Edit a lesson'};
export const dynamic='force-dynamic';
export default async function EditLessonPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{saved?:string}>}){
  const actor=await requireAdmin();
  const id=(await params).id;
  let data;
  try {validId(id);data=await Promise.all([getLesson(getPool(),actor.id,id),listTopics(getPool(),actor.id),listAssets(getPool(),actor.id)]);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const [snapshot,topics,assets]=data;
  const notice=(await searchParams).saved==='1'&&snapshot.status==='draft'?'Draft saved. Your lesson is private.':'';
  return <LessonEditor key={id} initial={snapshot} topics={topics} initialAssets={assets} initialNotice={notice}/>;
}
