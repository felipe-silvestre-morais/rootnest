import {notFound} from 'next/navigation';
import {currentParent} from '@/server/auth/session';
import {readableLesson,relatedLessons} from '@/server/catalogue/service';
import {pathsWithLesson} from '@/server/paths/service';
import {getPool} from '@/server/db/client';
import {uuidPattern} from '@/features/authoring/document';
import {LessonDetail} from '@/components/catalogue/lesson-detail';
import {communityFor} from '@/server/community/service';
import {lessonForViewer} from '@/server/access/viewer';
export const metadata={title:'Your saved lesson',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function ExactLesson({params}:{params:Promise<{id:string}>}){const {id}=await params;if(!uuidPattern.test(id))notFound();const parent=await currentParent(),found=await readableLesson(getPool(),parent?.id??null,id);if(!found)notFound();const data=await lessonForViewer(getPool(),parent?.id??null,found);const [community,paths,related]=await Promise.all([communityFor(getPool(),parent?.id??null,'lesson',data.lesson.lesson_id),pathsWithLesson(getPool(),data.lesson.lesson_id),relatedLessons(getPool(),data.lesson)]);return <LessonDetail {...data} community={community} paths={paths} related={related}/>;}
