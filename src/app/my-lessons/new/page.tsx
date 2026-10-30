import {requireParent} from '@/server/auth/session';
import {listTopics} from '@/server/authoring/service';
import {listAssets} from '@/server/media/service';
import {getPool} from '@/server/db/client';
import {emptyLesson} from '@/features/authoring/document';
import {LessonEditor} from '@/components/studio/lesson-editor';
export const metadata={title:'Make a lesson',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function NewContributionPage(){const parent=await requireParent();const [topics,assets]=await Promise.all([listTopics(getPool(),parent.id),listAssets(getPool(),parent.id)]);return <LessonEditor key="new" mode="parent" initial={{actorId:parent.id,revisionNumber:1,editVersion:0,status:'draft',frozen:false,document:emptyLesson(topics[0]?.id),history:[]}} topics={topics} initialAssets={assets}/>;}
