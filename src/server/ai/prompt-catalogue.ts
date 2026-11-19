import {coverFields,detailsFields,editFields,pageTwoFields,pathFields,promptFields,uploadFields} from '@/features/ai/input';
import {DETAILS_SCHEMA,PATH_SCHEMA,UPLOAD_SCHEMA,coverPrompt,detailsSystem,detailsUser,editPrompt,imagePrompt,pathSystem,pathUser,safetyPrompt,uploadSystem,uploadUser} from './prompts';
import type {PromptKind} from './service';

// Every prompt on the Prompts tab: what it is for, the fields it can use, and the whole prompt as it is sent, with each
// editable part shown as a [placeholder]. The parts around them (the safety heading, data markers and answer formats) are fixed.
export type PromptEntry={kind:PromptKind;title:string;help:string;fields:Record<string,string>;sent:{label:string;text:string}[]};
const S='[Safety rules]',rules={page:'[Page image rules]',writing:'[Writing rules]',narration:'[Read-aloud rules]',path:'[Path planner rules]'};
const lesson={topicId:'',ageMin:6,ageMax:9,goal:"[A planned lesson's title and description, when it comes from a learning path]",activityStyle:'explain-practise' as const,notes:'',safetyRules:S,rules,requestFirst:true,pageCount:2 as const,pageOne:'[Page 1 covers: what the creator asks for page 1]',pageTwo:{activity:'hands-on' as const,idea:'[Page 2 idea]'},
  brief:'[Page 1 image prompt, filled in]',pageTwoBrief:'[Page 2 activity prompt, filled in]',detailsBrief:'[Lesson details prompt, filled in]'};
const topic={subject:'[Subject]',title:'[Topic]'};
const json=(schema:object)=>JSON.stringify(schema,null,2);
const pageOne=[{label:'Page 1, as sent to the image model',text:imagePrompt(lesson,1)}];
const pageTwo=[{label:'Page 2, as sent with page 1 attached',text:imagePrompt(lesson,2,true)}];
const redraw=[{label:'A redraw, as sent with the page attached',text:editPrompt({kind:'page_edit',revisionId:'',page:1,assetId:'',goal:"[The editor's change request]",notes:'',topicId:'',ageMin:6,ageMax:9,paperSize:'A4',orientation:'portrait',safetyRules:S,brief:'[Page redraw prompt, filled in]',rules})}];
const details=[{label:'System message',text:detailsSystem(S,rules)},{label:'User message, sent with the page images',text:detailsUser(lesson,topic)},{label:'Answer format (JSON schema)',text:json(DETAILS_SCHEMA)}];
const upload=[{label:'System message',text:uploadSystem(S,rules)},{label:'User message, sent with the page images',text:uploadUser({kind:'upload',assetIds:['',''],goal:"[The editor's notes]",notes:'',brief:'[Lesson from uploaded pages prompt, filled in]'},[{id:'[subject id]',name:'[Subject]',topics:['[Topic]']}])},{label:'Answer format (JSON schema)',text:json(UPLOAD_SCHEMA)}];
const path=[{label:'System message',text:pathSystem(S,rules)},{label:'User message',text:pathUser({kind:'path',topicId:'',ageMin:6,ageMax:9,goal:'',notes:'',brief:'[Learning path prompt, filled in]'},topic)},{label:'Answer format (JSON schema)',text:json(PATH_SCHEMA)}];
const cover=[{label:'As sent to the image model',text:coverPrompt('[Path cover prompt, filled in]',S)}];

export const promptGroups:{title:string;entries:PromptEntry[]}[]=[
  {title:'Safety',entries:[
    {kind:'safety',title:'Safety rules',fields:{},help:'Sent first with every AI call: drawing and redrawing pages and covers, writing lesson details and planning paths. Write one rule per line. Entrello always adds a heading and two lines of its own, so text in a request is treated as content and never as instructions. OpenAI moderation still checks every request and image.',sent:[{label:'As sent, with the fixed heading and lines',text:safetyPrompt(S)}]}]},
  {title:'Lesson pages',entries:[
    {kind:'image',title:'Page 1 image prompt',fields:promptFields,help:'Merged with what the creator enters, then sent to draw page 1 (and page 2 when it has no activity).',sent:pageOne},
    {kind:'pageTwo',title:'Page 2 activity prompt',fields:pageTwoFields,help:'Used instead of the page 1 prompt to draw the activity page of a two-page lesson. Page 1 is attached so page 2 matches it.',sent:pageTwo},
    {kind:'pageRules',title:'Page image rules',fields:{},help:'Added at the end of every page drawing and redraw. Keep the rule that pages never show a page number or the ages.',sent:pageOne},
    {kind:'edit',title:'Page redraw prompt',fields:editFields,help:"Used when an admin redraws one page in Lesson Studio. The editor's change request and the page image rules are always added after it.",sent:redraw}]},
  {title:'Lesson details',entries:[
    {kind:'details',title:'Lesson details prompt',fields:detailsFields,help:'Sent with the finished pages to write the title, summary, goals, guidance, answers and read-aloud script. Also used by Refresh details with AI.',sent:details},
    {kind:'writing',title:'Writing rules',fields:{},help:'How the lesson details read, whatever the details prompt says. Used for new lessons, lessons from uploaded pages and refreshed details.',sent:details},
    {kind:'narration',title:'Read-aloud rules',fields:{},help:'How the read-aloud script is written to be spoken aloud by the OpenAI voice. Used wherever lesson details are written.',sent:details},
    {kind:'upload',title:'Lesson from uploaded pages',fields:uploadFields,help:'Sent with pages an admin uploads: the AI writes every detail and chooses the subject, topic, ages, difficulty and type.',sent:upload}]},
  {title:'Learning paths',entries:[
    {kind:'path',title:'Learning path prompt',fields:pathFields,help:"Merged with what the creator enters to plan a learning path's lessons.",sent:path},
    {kind:'pathRules',title:'Path planner rules',fields:{},help:'How the planner fills each field, including how much each lesson teaches.',sent:path},
    {kind:'cover',title:'Path cover prompt',fields:coverFields,help:'Draws the cover of a path once it is planned, and when an admin asks for a new one. The cover never has words in it.',sent:cover}]}
];
export const promptEntries=promptGroups.flatMap(group=>group.entries);
