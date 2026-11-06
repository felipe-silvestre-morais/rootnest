import Link from 'next/link';
import {requireAdmin} from '@/server/authoring/http';
import {pilotOverview,promptSettings} from '@/server/ai/service';
import {promptEntries,promptGroups} from '@/server/ai/prompt-catalogue';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {PromptTemplateEditor} from '@/components/ai/pilot-controls';
export const metadata={title:'AI prompts'};
export const dynamic='force-dynamic';
// One prompt at a time, chosen from the list. Each request keeps the prompts it used, so a change only affects new requests.
export default async function AiPromptsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const actor=await requireAdmin(),{prompts}=await pilotOverview(getPool(),actor.id,readAiConfig()),chosen=(await searchParams).p;
  const entry=promptEntries.find(item=>item.kind===chosen)??promptEntries[0],edited=(kind:keyof typeof promptSettings)=>prompts[kind]!==promptSettings[kind].fallback;
  return <div className="ai-prompts">
    <nav className="ai-prompt-nav" aria-label="Prompts">{promptGroups.map(group=><div key={group.title}><h2>{group.title}</h2><ul>{group.entries.map(item=><li key={item.kind}><Link href={`/admin/ai/prompts?p=${item.kind}`} scroll={false} aria-current={item.kind===entry.kind?'page':undefined}>{item.title}{edited(item.kind)&&<span className="ai-prompt-edited">Edited</span>}</Link></li>)}</ul></div>)}</nav>
    <PromptTemplateEditor key={entry.kind} kind={entry.kind} title={entry.title} help={entry.help} fields={entry.fields} initial={prompts[entry.kind]} fallback={promptSettings[entry.kind].fallback} sent={entry.sent}/>
  </div>;
}
