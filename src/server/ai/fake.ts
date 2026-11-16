import sharp from 'sharp';
import {noUsage,tokensFor} from './pricing';
import {ProviderError,type AiProvider} from './provider';
import type {DetailsOutput,PathOutput,UploadOutput} from './prompts';

// About 300 spoken words, inside the read-aloud length guide. It teaches the topic and never describes the pages.
const fakeNarration=(about:string)=>[`[warmly] Hello there! Today we are going to find out all about ${about}.`,
  ...Array.from({length:6},(_,i)=>`[curious] Here is idea number ${i+1}. ${about[0].toUpperCase()}${about.slice(1)} are all around us, at home, at school and outside. Can you think of one you saw today? [pause] Well done, that is a great example. Every time you spot one, say its name out loud and tell your grown-up why it fits.`),
  `[excited] Now let's go on a hunt for one more example of ${about} around you. [softly] Take your time, there is no rush at all. [cheerfully] You did a WONDERFUL job today. Goodbye for now!`].join(' ');
// Deterministic offline provider for development and tests. Markers in request notes drive
// each pipeline path: fake:unsafe, fake:refuse, fake:error, fake:edit-error, fake:cover-error.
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
          summary:`Get ready to discover ${about}! Your child will spot them all around the home, name them with confidence and share a fun hunt with you. A bright, playful way to make ${lesson.subject} feel like an adventure.`,
          objectives:[`Point to and name the main ideas about ${about} shown on the page, using their own words`,`Describe one example of ${about} they can find at home or outside with a parent`,`Explain to a parent why the example they chose fits, using one simple reason`],
          prerequisites:[`Be able to sit and look at a picture page with a parent for about ten minutes`],
          tags:[about,String(lesson.subject).toLowerCase(),'looking closely','talking together'],
          pages:Array.from({length:Number(lesson.pages)||1},(_,i)=>({description:i===0?`What ${about} are and where we can spot them every day.`:`A hands-on hunt to find and name ${about} at home.`})),
          parentGuidance:`Time: about 20 minutes. You need: crayons and a few safe objects from home.
• Ask what your child already knows about ${about}.
• Talk through each idea together and name the examples.
• Let them try the activity, then check it together.
Tip: go on a short hunt for ${about} around the house.`,
          answers:[`What are ${about}? Things we can see and name around us.`,`Where did you spot one today? Any real example from home or outside.`,`Which one is your favourite? Any choice, with a simple reason.`,`How can you tell it is one? It has the shape or feature we talked about.`],
          narration:fakeNarration(about),estimatedMinutes:20,factChecks:[{claim:lesson.topic,confidence:'high',note:'Fake provider output.'}]};
        return {...trace(call.user,1400),output:output as T,refusal:null};
      }
      if(call.schemaName==='lesson_upload'){
        const lesson=JSON.parse(call.user.split('<<LESSON>>')[1].split('<<END LESSON>>')[0]),subject=lesson.subjects?.[0]??{id:'',name:'Science',topics:[]},topic=String(subject.topics?.[0]??'Looking closely');
        const output:UploadOutput={safety:{appropriate:true,concerns:[]},title:`${topic}: a picture lesson to share`,
          summary:`Dive into ${topic.toLowerCase()} with a colourful lesson to share. Your child will explore the big ideas, try a fun activity with you and explain what they learned in their own words.`,
          objectives:[`Name the main ideas about ${topic.toLowerCase()} shown on the pages`,'Explain one idea to a parent using their own words'],
          prerequisites:['Be able to sit and look at a picture page with a parent for about ten minutes'],
          tags:[topic.toLowerCase(),String(subject.name).toLowerCase(),'looking closely'],
          pages:Array.from({length:Number(lesson.pages)||1},()=>({description:`The main ideas of ${topic.toLowerCase()}, with examples to talk about together.`})),
          parentGuidance:`Time: about 20 minutes. You need: pencils or crayons.
• Sit together somewhere quiet and read each idea aloud.
• Help with one example, then let your child try the rest.
• Praise careful thinking more than the right answer.
Tip: ask your child to teach the idea back to you tomorrow.`,
          answers:['What is the big idea of this lesson? The main idea in your own words.','Can you give me one example? Any example your child explains correctly.','What surprised you most? Any fact your child remembers.','Where could we see this at home? Any sensible place or object.'],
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
          const pages={pages:two?2:1,pageOneCovers:[`What is ${about}? ${about[0].toUpperCase()}${about.slice(1)} is all around us. A big labelled picture shows its main parts and what each part does.`,`Where do we meet ${about}? At home we see it in the kitchen and the garden, where it helps us every day in ways we can see and touch.`,`How does ${about} work? Three numbered steps show what happens first, next and last, and the reason each step leads to the next one.`,`Kinds of ${about}: three real examples, each named and pictured, show how it looks different from one place in the world to another.`,`Why does ${about} matter? People and animals depend on it, and one short example shows what would change without it.`,`Did you know? One surprising true fact about ${about}, with the reason it happens explained in a single short sentence.`],pageTwoActivity:two?(i===0?'hands-on':'quiz'):'none',pageTwoIdea:two?(i===0?`Build a small model of ${about} with blocks or paper and talk about each part you made.`:`Answer four picture questions about ${about} by circling the right picture for each one.`):''};
          return last?{...pages,title:`${about[0].toUpperCase()}${about.slice(1)}: what we learned quiz`,lessonType:'quiz',difficulty:'developing',paperSize:'A4',orientation:'portrait',
            description:`A short recap of everything your child learned about ${about} on this path, with a friendly picture of each idea. Then your child answers a few quick questions and points to the right pictures, so you can see what they remember and what to revisit together.`}:{...pages,title:`${about[0].toUpperCase()}${about.slice(1)}: ${steps[i%steps.length]} together`,lessonType:i%3===1?'explain':i%3===2?'hands-on':'explain-practise',difficulty:i<n/2?'introductory':'developing',paperSize:'A4',orientation:i%3===2?'landscape':'portrait',
            description:`Your child explores ${about} through ${steps[i%steps.length]}. The page shows a large friendly picture with clear labels and one short activity. Together you talk about what you see, try the activity with safe things from home, and say one thing your child learned today.`};})};
        return {...trace(call.user,700),output:output as T,refusal:null};
      }
      if(call.schemaName==='blog_post'){
        const request=call.user.split('<<REQUEST>>')[1]?.split('<<END REQUEST>>')[0].trim()??'',about=request.split(/[.!?\n]/)[0].slice(0,60).trim().toLowerCase();
        const marker=/\[\[(?:lesson|path):[0-9a-f-]{36}\]\]/i.exec(call.user)?.[0];
        const body=[`We have some news to share about ${about}.`,`## What is new`,`- Something to **print** and try at home\n- A short activity for a quiet afternoon`,...(marker?[marker]:[]),`## Try it this week`,`Have a look on [Explore](/explore) and pick one to start with.`,`![no pictures](image:00000000-0000-0000-0000-000000000000)`,`[[lesson:11111111-1111-1111-1111-111111111111]]`].join('\n\n');
        return {...trace(call.user,600),output:{title:`News about ${about}`,summary:`A quick look at ${about}, and how to try it at home this week.`,category:'news',body} as T,refusal:null};
      }
      throw new ProviderError(`The fake provider has no answer for ${call.schemaName}.`,false,false,'fake-unknown',400);
    },
    async image(call){
      if(call.prompt.includes('fake:error')&&failures++<1) throw new ProviderError('Rate limited.',true,false,'fake-error',429);
      if(call.prompt.includes('fake:cover-error')) throw new ProviderError('The provider could not draw this picture.',false,false,'fake-error',400);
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
