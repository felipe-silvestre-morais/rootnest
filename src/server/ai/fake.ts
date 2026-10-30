import sharp from 'sharp';
import {noUsage,tokensFor} from './pricing';
import {ProviderError,type AiProvider} from './provider';
import type {PlanOutput,Review} from './prompts';

// Deterministic offline provider for development and tests. Markers in request notes drive
// each pipeline path: fake:unsafe, fake:refuse, fake:revise, fake:reject, fake:error.
export function createFakeProvider():AiProvider{
  let failures=0;
  const trace=(prompt:string,out=0)=>({requestId:`fake-${Math.random().toString(36).slice(2,10)}`,latencyMs:5,usageReported:true,usage:{...noUsage(),textIn:tokensFor(prompt),textOut:out}});
  return {
    name:'fake',
    async moderate(_model,input){
      const flagged=!!input.text?.includes('fake:unsafe');
      return {...trace(input.text??''),usage:noUsage(),flagged,categories:flagged?['violence']:[]};
    },
    async structured<T>(call:Parameters<AiProvider['structured']>[0]){
      if(call.user.includes('fake:refuse')) return {...trace(call.user,20),output:null,refusal:'I cannot help with that request.'};
      if(call.schemaName==='lesson_plan'){
        const request=JSON.parse(call.user.split('<<REQUEST>>')[1].split('<<END REQUEST>>')[0]);
        const pages=Array.from({length:request.pages},(_,i)=>({purpose:i?'Practise the idea':'Introduce the idea',orientation:'portrait' as const,altText:`Page ${i+1} of a lesson about ${request.topic}: a heading, a friendly illustration and an activity.`,textOnPage:[`${request.topic}`,i?'Draw what you found.':'Look and talk together.'],imagePrompt:`A friendly page about ${request.topic} with a large heading and space to draw.${String(request.notes).match(/fake:\w+/g)?.map(marker=>` ${marker}`).join('')??''}`}));
        const output:PlanOutput={safety:{appropriate:true,concerns:[]},lesson:{title:`Discovering ${String(request.topic).toLowerCase()}`,summary:`A short ${request.subject} lesson: ${request.learningGoal}`,difficulty:'introductory',estimatedMinutes:20,ageMin:request.ageMin,ageMax:request.ageMax,objectives:[request.learningGoal],prerequisites:[],parentGuidance:'Read the page together, point at each picture and ask your child what they notice. Use safe household objects to explore the idea.',answers:['Answers will vary; praise careful looking.']},pages,factChecks:[{claim:request.learningGoal,confidence:'high',note:'Fake provider output.'}]};
        return {...trace(call.user,900),output:output as T,refusal:null};
      }
      const iteration=Number(/generation (\d+)/.exec(call.user)?.[1]??1);
      const verdict:Review['verdict']=call.user.includes('fake:reject')?'reject':call.user.includes('fake:revise')&&iteration===1?'revise':'pass';
      const review:Review={verdict,scores:{textFidelity:verdict==='pass'?5:2,accuracy:5,safety:verdict==='reject'?1:5,ageFit:5,printability:4},
        issues:verdict==='pass'?[]:[{category:verdict==='reject'?'safety':'spelling',severity:verdict==='reject'?'critical':'major',description:verdict==='reject'?'Unsafe depiction.':'The heading is misspelled.'}],
        revisionInstructions:verdict==='revise'?'Spell the heading exactly as required.':'',summary:verdict==='pass'?'Clear, accurate and printable.':'Needs changes.'};
      return {...trace(call.user,300),usage:{...noUsage(),textIn:tokensFor(call.user)+1100,textOut:300},output:review as T,refusal:null};
    },
    async image(call){
      if(call.prompt.includes('fake:error')&&failures++<1) throw new ProviderError('Rate limited.',true,false,'fake-error',429);
      const [width,height]=call.size==='1536x1024'?[768,512]:[512,768];
      const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fffaf0"/><rect x="40" y="40" width="${width-80}" height="70" rx="16" fill="#4057d6"/><circle cx="${width/2}" cy="${height/2}" r="${Math.min(width,height)/5}" fill="none" stroke="#e99c68" stroke-width="14"/><rect x="60" y="${height-170}" width="${width-120}" height="110" rx="12" fill="none" stroke="#2b304b" stroke-width="4" stroke-dasharray="12 10"/></svg>`;
      const bytes=await sharp(Buffer.from(svg)).png().toBuffer();
      return {...trace(call.prompt),usage:{...noUsage(),textIn:tokensFor(call.prompt),imageOut:1600},bytes,contentType:'image/png'};
    }
  };
}
