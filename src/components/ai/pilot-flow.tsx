import {AudioLines,ChevronRight,FileText,Gauge,Image as ImageIcon,ListOrdered,PauseCircle,RotateCcw,Route,ScrollText,ShieldCheck,UserRound} from 'lucide-react';
import type {AiConfig} from '@/config/ai';
import {money} from './status';

type Step={title:string;who:string;text:string;stop?:string};
type Phase={title:string;icon:typeof FileText;steps:Step[];loop?:string};
function Phases({phases}:{phases:Phase[]}){
  let number=0;
  return <ol className={`ai-flow-phases${phases.length===3?' is-three':''}`}>{phases.map(({title,icon:Icon,steps,loop},index)=><li key={title} className="ai-flow-phase">
      <h3><span className="ai-flow-phase-icon" aria-hidden="true"><Icon size={18}/></span>{title}</h3>
      <ol className="ai-flow-steps">{steps.map(step=>{number++;return <li key={step.title} value={number}><span className="ai-flow-number" aria-hidden="true">{number}</span><div><strong>{step.title}</strong><span className="ai-flow-who">{step.who}</span><p>{step.text}</p>{step.stop&&<p className="ai-flow-stop"><ShieldCheck size={14} aria-hidden="true"/>{step.stop}</p>}</div></li>;})}</ol>
      {loop&&<p className="ai-flow-loop"><RotateCcw size={15} aria-hidden="true"/>{loop}</p>}
      {index<phases.length-1&&<span className="ai-flow-arrow" aria-hidden="true"><ChevronRight size={20}/></span>}</li>)}</ol>;
}
// How a lesson moves through the pilot, for admins seeing it for the first time. Mirrors src/server/ai/pipeline.ts.
export function PilotFlow({config}:{config:AiConfig}){
  const m=config.models;
  const phases:Phase[]=[
    {title:'The request',icon:UserRound,steps:[
      {title:'The creator fills in the form',who:'Admin',text:'Subject, topic, ages, difficulty, lesson type, paper size, orientation and their own words. These are merged into the page and details prompts on the Prompts tab.'},
      {title:'Request safety check',who:m.moderation,text:'Checks the creator’s words before anything is drawn.',stop:'Flagged words stop the request as Blocked.'}]},
    {title:'Each page, one or two',icon:ImageIcon,steps:[
      {title:'Draw the page',who:`${m.image}, ${config.imageQuality} quality`,text:'The page image prompt plus the safety rules, what page 1 covers and the page image rules. Page 2 of a two-page lesson uses the page 2 activity prompt instead, with page 1 attached so it matches. Each page, text and pictures, is one image, drawn once.'},
      {title:'Image safety check',who:m.moderation,text:'Checks the finished picture.',stop:'A flagged image stops the request as Blocked.'}]},
    {title:'Lesson details',icon:ScrollText,steps:[
      {title:'Write the details',who:m.text,text:'Reads every final page with the lesson details prompt and returns the title, summary, learning goals, what to know first, tags, page descriptions, parent guidance, answers, time and facts to check. Entrello counts the words and notes any field outside its range.'},
      {title:'Details safety check',who:m.moderation,text:'Checks everything a parent or child will read.',stop:'Flagged text stops the request as Blocked.'}]},
    {title:'A person decides',icon:FileText,steps:[
      {title:'Private draft',who:'Lesson Studio',text:'The draft opens for the creator, marked as AI-generated and not reviewed. Check each page there, and redraw one with a change request if it needs fixing. It is never published on its own: an editor must review it first.'}]}
  ];
  return <section className="studio-section ai-flow" aria-labelledby="ai-flow-title"><h2 id="ai-flow-title">How an AI lesson is made</h2>
    <p className="studio-help">Every lesson follows these steps in order. Each step is saved as it finishes, so you can follow it on the request’s page.</p>
    <Phases phases={phases}/>
    <ul className="ai-flow-always" aria-label="On every call">
      <li><Gauge size={17} aria-hidden="true"/><span><strong>Budget first.</strong> Before each paid call the cost is reserved. The request stops if it would pass {money(config.requestMaxUsd)} or this month’s {money(config.monthlyBudgetUsd)}.</span></li>
      <li><PauseCircle size={17} aria-hidden="true"/><span><strong>Pause any time.</strong> Pausing stops every request before its next call.</span></li>
      <li><ScrollText size={17} aria-hidden="true"/><span><strong>Everything is traced.</strong> Each prompt, answer, cost and time is kept on the request’s page and in the CSV.</span></li>
      <li><RotateCcw size={17} aria-hidden="true"/><span><strong>Resume without paying twice.</strong> A failed or paused request continues from the last finished step.</span></li>
    </ul>
  </section>;
}

// How a lesson's read-aloud audio is made. Mirrors src/server/voice/service.ts.
export function ReadAloudFlow({config,voice}:{config:AiConfig;voice:{model:string;voice:string;fake:boolean}}){
  const who=voice.fake?'Test voice (a short chime)':`${voice.model}, ${voice.voice}`;
  const phases:Phase[]=[
    {title:'The script',icon:ScrollText,steps:[
      {title:'Write the script',who:config.models.text,text:'Written with the lesson details, as plain spoken words: a friendly teacher talking to the child, following the read-aloud rules on the Prompts tab.'},
      {title:'Generate audio',who:'Admin, in Lesson Studio',text:'After saving the lesson, an admin generates the audio. The cost is checked against this month’s budget first.',stop:'If the budget is used up, no audio is made.'}]},
    {title:'The voice',icon:AudioLines,steps:[
      {title:'Clean the script',who:'Entrello',text:'Words in [brackets] from older scripts are removed, and [pause] becomes a pause. The saved script is not changed.'},
      {title:'Read it aloud',who,text:'Reads the script word for word in a lively, playful voice. The audio is saved as an MP3.'},
      {title:'Check the reading',who:'Entrello',text:'Compares what the voice said with the script.',stop:'A big difference shows a warning in the studio, so an admin listens before publishing.'}]},
    {title:'Families listen',icon:UserRound,steps:[
      {title:'Listen to this lesson',who:'Lesson page',text:'Once the lesson is published, families can play the audio, as long as it matches the saved script. Editing the script hides it until it is generated again.'}]}
  ];
  return <section className="studio-section ai-flow" aria-labelledby="ai-voice-flow-title"><h2 id="ai-voice-flow-title">How the read-aloud audio is made</h2>
    <p className="studio-help">AI lessons come with a read-aloud script. The audio is made one lesson at a time, when an admin asks for it, and its cost counts toward this month’s {money(config.monthlyBudgetUsd)} budget.</p>
    <Phases phases={phases}/>
  </section>;
}

// A learning path is planned in one call; its lessons then go through the lesson flow one at a time.
export function PathFlow({config}:{config:AiConfig}){
  const m=config.models;
  const phases:Phase[]=[
    {title:'The request',icon:UserRound,steps:[
      {title:'The creator fills in the form',who:'Admin',text:'Subject, topic, ages, number of lessons and their own words, merged into the learning path prompt on the Prompts tab.'},
      {title:'Request safety check',who:m.moderation,text:'Checks the creator’s words before anything is planned.',stop:'Flagged words stop the request as Blocked.'}]},
    {title:'The plan',icon:ListOrdered,steps:[
      {title:'Plan the lessons',who:m.text,text:'Returns the path’s title, summary, learning goal, before you begin and tags, and each lesson’s title, description, type, pages, what page 1 covers and any page 2 activity, in teaching order. Entrello counts the words and notes any field outside its range.'},
      {title:'Plan safety check',who:m.moderation,text:'Checks everything a parent will read.',stop:'Flagged text stops the request as Blocked.'},
      {title:'Draw the cover',who:`${m.image}, ${config.imageQuality} quality`,text:'One landscape picture with no words, from the path cover prompt, checked like a page.',stop:'If the cover cannot be drawn, the path is still ready: make one from the path.'}]},
    {title:'A person decides',icon:Route,steps:[
      {title:'Private draft path',who:'Path workshop',text:'The path opens with its lessons planned but not made. Edit, reorder, remove or add planned lessons.'},
      {title:'Generate each lesson',who:'The lesson flow above',text:'Generate lesson, on the path page, makes each lesson from its planned details. Each draft is reviewed and published as usual; the lessons join the path when the path is published.'}]}
  ];
  return <section className="studio-section ai-flow" aria-labelledby="ai-path-flow-title"><h2 id="ai-path-flow-title">How an AI learning path is made</h2>
    <p className="studio-help">A path is planned in one call. Its lessons are made later, one at a time, so you choose what to spend on each.</p>
    <Phases phases={phases}/>
  </section>;
}
