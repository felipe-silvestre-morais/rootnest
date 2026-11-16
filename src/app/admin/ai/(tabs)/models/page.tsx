import {requireAdmin} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {aiConfigFor} from '@/server/ai/service';
import {readAiConfig} from '@/config/ai';
import {IMAGE_QUALITIES,ended,optionsFor,pageCost,textCallCost} from '@/config/ai-models';
import {ModelPicker} from '@/components/ai/model-picker';
import {VoicePicker} from '@/components/ai/voice-picker';
import {VOICES,readVoiceConfig} from '@/config/voice';
import {voiceConfigFor} from '@/server/voice/service';
import {readAloudEstimate} from '@/server/voice/cost';
export const metadata={title:'AI models'};
export const dynamic='force-dynamic';
// The models new requests use, with what each is good at and what it costs next to the recommended one.
export default async function AiModelsPage(){
  const actor=await requireAdmin(),defaults=readAiConfig(),config=await aiConfigFor(getPool(),actor.id,defaults);
  const unavailable=(id:string,endsOn?:string)=>ended({id,note:'',endsOn})?'Shut down by the provider. It can no longer be chosen.':config.prices[id]?null:'No price is known. Add one in AI_PRICING_JSON to choose it.';
  const text=optionsFor('text',config).map(option=>({...option,unavailable:unavailable(option.id,option.endsOn),cost:config.prices[option.id]?textCallCost(config.prices[option.id]):0}));
  const image=optionsFor('image',config).map(option=>{const price=config.prices[option.id];
    return {...option,unavailable:unavailable(option.id,option.endsOn),costs:{low:price?pageCost(price,'low'):0,medium:price?pageCost(price,'medium'):0,high:price?pageCost(price,'high'):0}};});
  const voiceDefaults=readVoiceConfig(),voice=await voiceConfigFor(getPool(),actor.id,voiceDefaults);
  // The two recommended voices first, cedar (the default) at the top.
  const voices=[...VOICES].sort((a,b)=>Number(b==='cedar')*2+Number(b==='marin')-Number(a==='cedar')*2-Number(a==='marin')).map(id=>id==='cedar'||id==='marin'?{id,tag:'Recommended',note:'One of OpenAI’s two best-quality voices for this model.'}:{id,note:'Also available on this model.'});
  return <><section className="studio-section" aria-labelledby="ai-models-title"><div className="ai-status-heading"><h2 id="ai-models-title">Models</h2></div>
    <p className="studio-help">Choose the models new AI requests use. Requests already made keep theirs, so the Requests tab can compare them. Costs are the most a call can reserve from the budget; the real cost is usually lower. Safety checks always use {config.models.moderation}, which is free.</p>
    <ModelPicker text={text} image={image} qualities={IMAGE_QUALITIES} fake={config.provider==='fake'}
      initial={{text:config.models.text,image:config.models.image,quality:config.imageQuality}} defaults={{text:defaults.models.text,image:defaults.models.image,quality:defaults.imageQuality}}/></section>
    <section className="studio-section" aria-labelledby="ai-voice-title"><div className="ai-status-heading"><h2 id="ai-voice-title">Read-aloud voice</h2></div>
      <p className="studio-help">Choose the voice that reads AI lessons to children. Admins generate audio one lesson at a time in Lesson Studio.</p>
      <VoicePicker voices={voices} model={voice.model} initial={voice.voice} fallback={voiceDefaults.voice} fake={voice.provider==='fake'} problem={voice.problem}
        lessonCost={readAloudEstimate(Array(450).fill('word').join(' '),voice)}/></section></>;
}
