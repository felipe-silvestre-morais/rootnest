import {notFound} from 'next/navigation';
import {validId} from '@/server/authoring/http';
import {requireParent} from '@/server/auth/session';
import {getLesson,listTopics} from '@/server/authoring/service';
import {listAssets} from '@/server/media/service';
import {getPool} from '@/server/db/client';
import {LessonEditor} from '@/components/studio/lesson-editor';
import {ContentError} from '@/features/authoring/document';
export const metadata={title:'My lesson',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function MyLessonPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{saved?:string;duplicated?:string}>}){
  const parent=await requireParent(),id=(await params).id;
  let data;
  try{validId(id);data=await Promise.all([getLesson(getPool(),parent.id,id),listTopics(getPool(),parent.id),listAssets(getPool(),parent.id)]);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const [snapshot,topics,assets]=data;
  const query=await searchParams,notice=query.duplicated==='1'&&snapshot.status==='draft'?'This is a new draft copy. The original lesson is unchanged.':query.saved==='1'&&snapshot.status==='draft'?'Draft saved. Only you and Rootnest admins can see it until you submit it.':'';
  return <LessonEditor key={`${id}:${snapshot.status}`} mode="parent" initial={snapshot} topics={topics} initialAssets={assets} initialNotice={notice}/>;
}
