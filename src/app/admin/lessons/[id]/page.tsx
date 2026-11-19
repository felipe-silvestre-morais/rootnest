import {notFound} from 'next/navigation';
import {requireAdmin,validId} from '@/server/authoring/http';
import {getLesson,listTopics} from '@/server/authoring/service';
import {listAssets} from '@/server/media/service';
import {getPool} from '@/server/db/client';
import {LessonEditor} from '@/components/studio/lesson-editor';
import {ContentError} from '@/features/authoring/document';
import {readVoiceConfig} from '@/config/voice';
import {readAiConfig} from '@/config/ai';
import {lessonToolCosts} from '@/server/ai/lesson-tools';
import {aiConfigFor} from '@/server/ai/service';
import {voiceConfigFor} from '@/server/voice/service';
import {readAloudEstimate} from '@/server/voice/cost';
export const metadata={title:'Edit a lesson'};
export const dynamic='force-dynamic';
export default async function EditLessonPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{saved?:string;duplicated?:string}>}){
  const actor=await requireAdmin();
  const id=(await params).id;
  let data;
  try {validId(id);data=await Promise.all([getLesson(getPool(),actor.id,id),listTopics(getPool(),actor.id),listAssets(getPool(),actor.id)]);}
  catch(error){if(error instanceof ContentError&&error.status===404)notFound();throw error;}
  const [snapshot,topics,assets]=data;
  const query=await searchParams,notice=query.duplicated==='1'&&snapshot.status==='draft'?'This is a new draft copy. The original lesson is unchanged.':query.saved==='1'&&snapshot.status==='draft'?'Draft saved. Your lesson is private.':'';
  // A minute of speech is about 150 words; the panel scales it to the script.
  const config=await voiceConfigFor(getPool(),actor.id,readVoiceConfig()),voice={problem:config.problem,usdPerMinute:readAloudEstimate(Array(150).fill('word').join(' '),config),fake:config.provider==='fake',voice:config.voice};
  const ai=await aiConfigFor(getPool(),actor.id,readAiConfig()),aiTools={...lessonToolCosts(ai),fake:ai.provider==='fake',problem:ai.problem??(ai.enabled?null:'The AI pilot is switched off. Set AI_PILOT_ENABLED=true to use it.')};
  return <LessonEditor key={id} initial={snapshot} topics={topics} initialAssets={assets} initialNotice={notice} voice={voice} aiTools={aiTools}/>;
}
