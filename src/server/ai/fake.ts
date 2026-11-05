import sharp from 'sharp';
import {noUsage,tokensFor} from './pricing';
import {ProviderError,type AiProvider} from './provider';
import type {DetailsOutput,PathOutput,Review,UploadOutput} from './prompts';

// About 320 spoken words, inside the read-aloud length guide.
const fakeNarration=(about:string)=>[`[warmly] Hello there! Today we are going to explore ${about} together, one picture at a time.`,
  ...Array.from({length:6},(_,i)=>`[curious] Look at picture number ${i+1} on the page. What colours can you see, and what shapes? Take a moment to look really closely... [pause] Can you point to the part that shows ${about}? Well done, that is just right. Tell your grown-up one thing you noticed about it, and why you think it is there.`),
  `[excited] Now let's find one more example of ${about} around you, at home or outside. [softly] Take your time, there is no rush at all. [cheerfully] You did a WONDERFUL job today. Goodbye for now!`].join(' ');
// Deterministic offline provider for development and tests. Markers in request notes drive
// each pipeline path: fake:unsafe, fake:refuse, fake:revise, fake:reject, fake:error, fake:edit-error.
export function createFakeProvider():AiProvider{
  let failures=0;
  const trace=(prompt:string,out=0)=>({requestId:`fake-${Math.random().toString(36).slice(2,10)}`,latencyMs:5,usageReported:true,usage:{...noUsage(),textIn:tokensFor(prompt),textOut:out}});
  return {
    name:'fake',
    async moderate(_model,input){
      const flagged=!!input.text?.includes('fake:unsafe');
      return {...trace(input.text??''),usage:noUsage(),flagged,categories:flagged?['sexual/minors']:[]};
    },
    async structured<T>(call:Parameters<AiProvider['structured']>[0]){
      if(call.user.includes('fake:refuse')) return {...trace(call.user,20),output:null,refusal:'I cannot help with that request.'};
      if(call.schemaName==='lesson_details'){
        const lesson=JSON.parse(call.user.split('<<LESSON>>')[1].split('<<END LESSON>>')[0]),topic=String(lesson.topic),about=topic.toLowerCase();
        const output:DetailsOutput={safety:{appropriate:true,concerns:[]},title:`Discovering ${about} together with pictures, talk and play`,
          summary:`In this ${lesson.subject} lesson your child explores ${about} through a bright illustrated page. They look closely, talk about what they notice and try a short activity with you. It builds careful looking and confident talk, two habits that help with every subject.`,
          objectives:[`Point to and name the main ideas about ${about} shown on the page, using their own words`,`Describe one example of ${about} they can find at home or outside with a parent`,`Explain to a parent why the example they chose fits, using one simple reason`],
          prerequisites:[`Be able to sit and look at a picture page with a parent for about ten minutes`],
          tags:[about,String(lesson.subject).toLowerCase(),'looking closely','talking together'],
          pages:Array.from({length:Number(lesson.pages)||1},(_,i)=>({description:`Page ${i+1} has a large heading about ${about} at the top. Below it a friendly illustration fills the middle of the page with clear examples to point at. At the bottom there is a dashed box where the child can draw or write what they found with a parent.`})),
          parentGuidance:`Before you start, print the page and find a quiet table with good light. You need only crayons or pencils and a few safe household objects that link to ${about}. Begin by asking your child what they already know, and listen without correcting. Read the heading aloud together and point at each picture in turn. Ask what they notice, and give them time to answer in their own words. If they get stuck, point to one detail and describe it yourself, then ask them to find another like it. Praise careful looking more than the right answer. When the page is done, walk around the house together and look for one more real example. To extend the lesson, ask them to draw that example from memory the next day and tell you about it. Keep the session short and cheerful, and stop while your child is still enjoying it, so they look forward to the next lesson with you.`,
          answers:[`Answers will vary. Accept any example your child can point to and describe, and ask them to say what makes it fit before you move on.`,`A good answer names the example and gives one simple reason, such as its shape, colour or what it is used for at home.`,`If your child draws something that does not fit, ask them to compare it with the page and decide together what to change.`],
          narration:fakeNarration(about),estimatedMinutes:20,factChecks:[{claim:lesson.topic,confidence:'high',note:'Fake provider output.'}]};
        return {...trace(call.user,1400),output:output as T,refusal:null};
      }
      if(call.schemaName==='lesson_upload'){
        const lesson=JSON.parse(call.user.split('<<LESSON>>')[1].split('<<END LESSON>>')[0]),subject=lesson.subjects?.[0]??{id:'',name:'Science',topics:[]},topic=String(subject.topics?.[0]??'Looking closely');
        const output:UploadOutput={safety:{appropriate:true,concerns:[]},title:`${topic}: a picture lesson to share`,
          summary:`Your child looks closely at the pages about ${topic.toLowerCase()} and talks about what they see. They try the activity with you and explain one idea in their own words.`,
          objectives:[`Name the main ideas about ${topic.toLowerCase()} shown on the pages`,'Explain one idea to a parent using their own words'],
          prerequisites:['Be able to sit and look at a picture page with a parent for about ten minutes'],
          tags:[topic.toLowerCase(),String(subject.name).toLowerCase(),'looking closely'],
          pages:Array.from({length:Number(lesson.pages)||1},(_,i)=>({description:`Page ${i+1} shows a labelled picture with a short activity.`})),
          parentGuidance:'Print the pages and sit together somewhere quiet. Read each heading aloud, point at the pictures and ask what your child notices. Help with one example, then let them try the rest. Praise careful looking more than the right answer.',
          answers:['What does the first picture show? Answer: the main idea named in the heading.','Can you point to one label and say what it means? Answer: any label your child explains correctly.'],
          narration:fakeNarration(topic.toLowerCase()),estimatedMinutes:20,factChecks:[{claim:topic,confidence:'high',note:'Fake provider output.'}],
          placement:{subjectId:String(subject.id),topic,ageMin:6,ageMax:9,difficulty:'introductory',lessonType:'explain-practise'}};
        return {...trace(call.user,900),output:output as T,refusal:null};
      }
      if(call.schemaName==='path_outline'){
        const path=JSON.parse(call.user.split('<<PATH>>')[1].split('<<END PATH>>')[0]),about=String(path.topic).toLowerCase(),steps=['first look','naming the parts','spotting patterns','sorting and comparing','making your own','explaining it','solving a puzzle','a real-life hunt','telling a story','building a model','asking big questions','showing what you know'];
        const output:PathOutput={safety:{appropriate:true,concerns:[]},title:`Exploring ${about} step by step at home`,
          summary:`This path takes your child from a first look at ${about} to explaining it in their own words. Each short lesson builds on the one before, with pictures to talk about and a simple activity to share. By the end your child can describe the main ideas and spot them in everyday life.`,
          goal:`Explain the main ideas of ${about} in their own words and point to real examples of them at home or outside.`,
          prerequisites:[`Sit with a parent for ten minutes to look at a picture and talk about ${about}`,'Have crayons or pencils, paper and a few safe objects from around the home ready'],
          tags:[about,String(path.subject).toLowerCase(),'step by step','learning together'],
          lessons:Array.from({length:Number(path.lessonCount)||5},(_,i)=>{const n=Number(path.lessonCount)||5,last=n>1&&i===n-1,two=!last&&i%3!==1;
          const pages={pages:two?2:1,pageOneCovers:[`What ${about} is, with a big labelled picture`,`Where we see ${about} at home and outside`,`Three simple examples to point at and name`],pageTwoActivity:two?(i===0?'hands-on':'quiz'):'none',pageTwoIdea:two?(i===0?`Build a small model of ${about} with blocks or paper and talk about each part you made.`:`Answer four picture questions about ${about} by circling the right picture for each one.`):''};
          return last?{...pages,title:`${about[0].toUpperCase()}${about.slice(1)}: what we learned quiz`,lessonType:'quiz',difficulty:'developing',paperSize:'A4',orientation:'portrait',
            description:`A short recap of everything your child learned about ${about} on this path, with a friendly picture of each idea. Then your child answers a few quick questions and points to the right pictures, so you can see what they remember and what to revisit together.`}:{...pages,title:`${about[0].toUpperCase()}${about.slice(1)}: ${steps[i%steps.length]} together`,lessonType:i%3===1?'explain':i%3===2?'hands-on':'explain-practise',difficulty:i<n/2?'introductory':'developing',paperSize:'A4',orientation:i%3===2?'landscape':'portrait',
            description:`Your child explores ${about} through ${steps[i%steps.length]}. The page shows a large friendly picture with clear labels and one short activity. Together you talk about what you see, try the activity with safe things from home, and say one thing your child learned today.`};})};
        return {...trace(call.user,700),output:output as T,refusal:null};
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
    },
    // The same page with a green mark in the corner, so a redraw (or a page 2 drawn from page 1) is easy to tell apart.
    // fake:error fails once and can be retried, as for new images; fake:edit-error fails for good.
    async editImage(call){
      if(call.prompt.includes('fake:error')&&failures++<1) throw new ProviderError('Rate limited.',true,false,'fake-error',429);
      if(call.prompt.includes('fake:edit-error')) throw new ProviderError('The provider could not edit this image.',false,false,'fake-error',400);
      const source=sharp(call.image),{width=512}=await source.metadata();
      const mark=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><circle cx="45" cy="45" r="38" fill="#2f9e6e"/><path d="M27 46l12 12 24-26" fill="none" stroke="#fff" stroke-width="9"/></svg>`);
      const bytes=await source.composite([{input:mark,top:16,left:Math.max(0,width-106)}]).png().toBuffer();
      return {...trace(call.prompt),usage:{...noUsage(),textIn:tokensFor(call.prompt),imageIn:1600,imageOut:1600},bytes,contentType:'image/png'};
    }
  };
}
