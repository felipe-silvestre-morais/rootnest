import type {Pool} from 'pg';
import type {AiConfig} from '@/config/ai';
import {applyChoice} from '@/config/ai-models';
import {ContentError,uuidPattern} from '@/features/authoring/document';
import {blogCategories,blogLimits,isBlogCategory,type BlogCategory,type BlogItem} from '@/features/blog/document';
import {withContentActor} from '../db/content-context';
import {assertReviewer} from '../editorial/service';
import {consumeLimit} from '../auth/rate-limit';
import {currentLessonCards} from '../catalogue/service';
import {currentPathViews} from '../paths/service';
import {costUsd,estimateText,round} from '../ai/pricing';
import {ProviderError,type AiProvider} from '../ai/provider';
import {log} from '../observability';

// The blog's AI writer (migration 0067): staff describe a post and AI drafts its title, summary and text.
// It runs straight away rather than through the AI queue, and its cost counts towards the AI pilot's monthly budget.
export const BLOG_AI_PROMPT_MAX=2000;
const MAX_OUTPUT_TOKENS=4000;
export type BlogAiDraft={title:string;summary:string;category:BlogCategory;body:string;costUsd:number};
type Output={title:string;summary:string;category:string;body:string};

export const BLOG_POST_SCHEMA={type:'object',additionalProperties:false,required:['title','summary','category','body'],properties:{
  title:{type:'string'},summary:{type:'string'},category:{type:'string',enum:Object.keys(blogCategories)},body:{type:'string'}}};

export const blogWriterSystem=`You write posts for the Rootnest blog. Rootnest is a website where parents and carers find printable, parent-led lessons and learning paths for children aged 3 to 13. Rootnest editors check every lesson. The readers are parents and carers.

How to write:
- British English. Warm, clear and practical. Short paragraphs and plain words; no jargon, hype or emojis. Speak to parents as "you".
- Only state facts given in the request or in the attached lessons and paths. Never invent dates, prices, numbers, quotes, people, awards or features. Leave out anything you do not know.
- Never include personal details about any child or family.

Fields:
- title: up to 90 characters, no full stop at the end.
- summary: one or two sentences, up to 250 characters. It shows on the blog page and when the post is shared.
- category: news, new-lessons, new-features or tips. Keep the kind chosen in the editor unless the request clearly fits another.
- body: about 250 to 600 words unless the request asks for something else.

The body uses this simple formatting only, with an empty line between blocks:
## Section heading
### Smaller heading
**bold** and *italic*
[words](/explore) for links: only Rootnest pages (starting with /) or https addresses that appear in the request
- a bullet item
1. a numbered item
> a highlighted quote, only when the request gives the words
--- for a divider
Do not use a single #, tables, pictures, HTML or code.

To show a lesson or path as a card inside the text, put its marker on a line of its own, exactly as listed, for example [[lesson:00000000-0000-0000-0000-000000000000]]. Use only the markers listed, each at most once, where the text talks about that lesson or path.`;

export function blogWriterUser(prompt:string,category:BlogCategory,cards:{marker:string;title:string;detail:string}[]){
  return [`Write a blog post from this request:\n<<REQUEST>>\n${prompt}\n<<END REQUEST>>`,
    `Kind of post chosen in the editor: ${category} (${blogCategories[category]}).`,
    cards.length?`Lessons and paths attached to the post:\n${cards.map(card=>`- ${card.marker} ${card.title} (${card.detail})`).join('\n')}`:'No lessons or paths are attached, so do not add card markers.'].join('\n\n');
}

const MARKER=/^\[\[(lesson|path):([0-9a-f-]{36})\]\]$/i;
const cut=(text:string,max:number)=>{const value=text.replace(/\s+/g,' ').trim();return value.length>max?`${value.slice(0,max-1).replace(/\s+\S*$/,'')}…`:value;};
// Keeps what the model wrote inside the blog's limits and formatting: no pictures, and cards only for attached items.
export function normaliseBlogDraft(output:Output,fallback:BlogCategory,allowed:Set<string>){
  const body=output.body.replace(/\r\n?/g,'\n').split('\n').filter(line=>{
    const trimmed=line.trim();
    if(/^!\[/.test(trimmed))return false;
    const marker=MARKER.exec(trimmed);
    return !marker||allowed.has(`${marker[1].toLowerCase()}:${marker[2].toLowerCase()}`);
  }).map(line=>line.replace(/^#\s+/,'## ').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'')).join('\n').replace(/\n{3,}/g,'\n\n').trim().slice(0,blogLimits.body);
  return {title:cut(output.title,blogLimits.title).replace(/\.$/,''),summary:cut(output.summary,blogLimits.summary),category:isBlogCategory(output.category)?output.category:fallback,body};
}

function readInput(input:unknown){
  const v=(input&&typeof input==='object'&&!Array.isArray(input)?input:{}) as Record<string,unknown>;
  const prompt=typeof v.prompt==='string'?v.prompt.replace(/\r\n?/g,'\n').trim():'';
  if(prompt.length<10)throw new ContentError('Tell the AI a little more about the post: what it is about and anything it must say.');
  if(prompt.length>BLOG_AI_PROMPT_MAX)throw new ContentError(`Keep the request under ${BLOG_AI_PROMPT_MAX} characters.`);
  const category=isBlogCategory(v.category)?v.category:'news';
  const items=(Array.isArray(v.items)?v.items:[]).slice(0,blogLimits.items).flatMap(item=>{
    const value=item as Record<string,unknown>|null;
    return value&&(value.kind==='lesson'||value.kind==='path')&&typeof value.id==='string'&&uuidPattern.test(value.id)?[{kind:value.kind,id:value.id.toLowerCase()} as BlogItem]:[];
  });
  return {prompt,category,items};
}

export async function draftPostWithAi({pool,provider,config}:{pool:Pool;provider:AiProvider;config:AiConfig},actor:string,input:unknown):Promise<BlogAiDraft>{
  const {prompt,category,items}=readInput(input);
  if(!config.enabled)throw new ContentError('The AI writer is switched off. An administrator can turn on the AI pilot.',409);
  if(config.problem)throw new ContentError(`The AI writer is not set up yet: ${config.problem}`,409);
  // Reserve the worst-case cost under the same lock the AI queue uses, so the two never overspend together.
  const reserved=await withContentActor(pool,actor,async client=>{
    await assertReviewer(client);
    const limit=await consumeLimit(pool,`blog-ai:${actor}`,20,3600);
    if(!limit.allowed)throw new ContentError('The AI has written a lot of posts in the last hour. Please try again later.',429);
    await client.query("SELECT pg_advisory_xact_lock(hashtext('rootnest-ai-spend'))");
    const control=(await client.query('SELECT paused,text_model FROM blog_ai_control()')).rows[0];
    if(control?.paused)throw new ContentError('The AI pilot is paused. An administrator can resume it on the AI pilot page.',409);
    const model=applyChoice(config,{text:control?.text_model??null,image:null,quality:null}).models.text,price=config.prices[model];
    const lessons=await currentLessonCards(client,items.filter(item=>item.kind==='lesson').map(item=>item.id));
    const paths=await currentPathViews(client,items.filter(item=>item.kind==='path').map(item=>item.id));
    const cards=[...lessons.map(card=>({marker:`[[lesson:${card.lessonId}]]`,title:card.title,detail:`lesson, ${card.subject}, ages ${card.ageMin} to ${card.ageMax}`})),
      ...paths.map(view=>({marker:`[[path:${view.pathId}]]`,title:view.title,detail:`learning path of ${view.items.length} lessons, ages ${view.ageMin} to ${view.ageMax}`}))];
    const user=blogWriterUser(prompt,category,cards),estimate=estimateText(price,blogWriterSystem+user,MAX_OUTPUT_TOKENS);
    const month=(await client.query('SELECT ai_month_spend($1) AS month',[provider.name])).rows[0]?.month;
    // No answer means the spend could not be read for this account: never treat that as nothing spent.
    if(month==null)throw new ContentError('This month’s AI spend could not be checked, so the AI writer is not available.',409);
    const spent=Number(month);
    if(spent+estimate>config.monthlyBudgetUsd)throw new ContentError(`This month's AI budget of $${config.monthlyBudgetUsd} would be exceeded. An administrator can raise it.`,409);
    if(estimate>config.requestMaxUsd)throw new ContentError(`One post would cost more than the $${config.requestMaxUsd} limit for a request.`,409);
    const id=(await client.query('INSERT INTO blog_ai_draft(author_id,prompt,provider,model,estimated_usd) VALUES(app_actor(),$1,$2,$3,$4) RETURNING id',[prompt,provider.name,model,round(estimate)])).rows[0].id as string;
    return {id,model,price,user,estimate,allowed:new Set(cards.map(card=>card.marker.slice(2,-2)))};
  },'blog');

  const settle=(fields:{status:string;cost:number;inputTokens?:number;outputTokens?:number;requestId?:string|null;latency?:number;error?:string})=>withContentActor(pool,actor,client=>client.query(
    'UPDATE blog_ai_draft SET status=$2,cost_usd=$3,input_tokens=$4,output_tokens=$5,provider_request_id=$6,latency_ms=$7,error=$8,settled_at=now() WHERE id=$1',
    [reserved.id,fields.status,fields.cost,fields.inputTokens??0,fields.outputTokens??0,fields.requestId??null,fields.latency??null,(fields.error??'').slice(0,1000)]),'blog');
  let result;
  try{
    result=await provider.structured<Output>({model:reserved.model,system:blogWriterSystem,user:reserved.user,schemaName:'blog_post',schema:BLOG_POST_SCHEMA,maxOutputTokens:MAX_OUTPUT_TOKENS,reasoningEffort:config.reasoningEffort});
  }catch(error){
    const known=error instanceof ProviderError?error:null;
    // A call that may have reached the provider keeps its reserved cost.
    await settle({status:known?.uncertain?'uncertain':'failed',cost:known?.uncertain?round(reserved.estimate):0,requestId:known?.requestId,error:known?.message??'Unexpected error while calling the provider.'});
    log.warn('blog.ai_draft_failed',{model:reserved.model,provider_status:known?.status,uncertain:known?.uncertain??false});
    throw new ContentError(known?.retryable?'The AI is busy right now. Please try again in a minute.':'The AI could not write this post. Try rewording the request.',503);
  }
  const cost=costUsd(reserved.price,result.usage);
  await settle({status:'succeeded',cost,inputTokens:result.usage.textIn,outputTokens:result.usage.textOut,requestId:result.requestId,latency:result.latencyMs,error:result.refusal??''});
  if(!result.output)throw new ContentError(`The AI would not write this post${result.refusal?`: ${result.refusal}`:'.'}`,422);
  const draft=normaliseBlogDraft(result.output,category,reserved.allowed);
  if(!draft.title||!draft.body)throw new ContentError('The AI did not write a usable post. Try again with more detail.',422);
  return {...draft,costUsd:cost};
}
// Whether the editor offers the AI writer, and why not when it does not. A pause is checked when it runs.
export function blogAiState(config:AiConfig){
  if(!config.enabled)return {available:false,note:'The AI writer is switched off because the AI pilot is not turned on for this site.'};
  if(config.problem)return {available:false,note:`The AI writer is not set up yet: ${config.problem}`};
  return {available:true,note:''};
}
