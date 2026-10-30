import {requireAdmin} from '@/server/authoring/http';
import {listTopics} from '@/server/authoring/service';
import {listAssets} from '@/server/media/service';
import {getPool} from '@/server/db/client';
import {emptyLesson} from '@/features/authoring/document';
import {LessonEditor} from '@/components/studio/lesson-editor';
export const metadata={title:'Create a lesson'};
export const dynamic='force-dynamic';
export default async function NewLessonPage(){const actor=await requireAdmin();const [topics,assets]=await Promise.all([listTopics(getPool(),actor.id),listAssets(getPool(),actor.id)]);return <LessonEditor key="new" initial={{actorId:actor.id,revisionNumber:1,editVersion:0,status:'draft',frozen:false,document:emptyLesson(topics[0]?.id),history:[]}} topics={topics} initialAssets={assets}/>;}
