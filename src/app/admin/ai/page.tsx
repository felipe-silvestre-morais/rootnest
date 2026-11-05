import Link from 'next/link';
import {Download,Route,Sparkles} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {pilotOverview} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {PilotControl,PromptTemplateEditor} from '@/components/ai/pilot-controls';
import {PathFlow,PilotFlow} from '@/components/ai/pilot-flow';
import {ButtonLink} from '@/components/ui/button';
import {StatusPill,money} from '@/components/ai/status';
export const metadata={title:'AI pilot'};
export const dynamic='force-dynamic';
export default async function AiPilotPage(){
  const actor=await requireAdmin(),config=readAiConfig();
  const overview=await pilotOverview(getPool(),actor.id,config);
  const {stats,reviews}=overview,used=Math.min(100,Math.round(overview.monthSpend/Math.max(config.monthlyBudgetUsd,0.000001)*100));
  const unavailable=config.problem??(!config.enabled?'The AI pilot is switched off. Set AI_PILOT_ENABLED=true to queue lessons.':overview.paused?'The AI pilot is paused. Resume it to queue lessons.':null);
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin/lessons">← Lesson Studio</Link><h1>AI pilot</h1><p>Admin-only lesson and learning path drafts from AI, with every prompt, review and cost traced. Drafts stay private and need editorial review.</p></div><span className="studio-book"><Sparkles size={42} aria-hidden="true"/></span></header>
    <section className="studio-section ai-status" aria-labelledby="pilot-status"><div className="ai-status-heading"><h2 id="pilot-status">Pilot status</h2><PilotControl paused={overview.paused}/></div>
      <p className="ai-config">Provider <strong>{config.provider}</strong> · images {config.models.image} ({config.imageQuality}) · review {config.models.review} · details {config.models.text}</p>
      <div className="ai-budget"><div className="ai-budget-label"><span>This month</span><strong>{money(overview.monthSpend)} of {money(config.monthlyBudgetUsd)}</strong></div><div className="ai-meter" role="meter" aria-label="Monthly AI budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}><span style={{width:`${used}%`}}/></div><p className="field-help">Each request is capped at {money(config.requestMaxUsd)}. Costs come from reported usage at configured prices; check them against the provider dashboard.</p></div>
      <dl className="metric-list">
        <div><dt>Requests</dt><dd>{stats.total}</dd></div><div><dt>Drafts ready</dt><dd>{stats.ready}</dd></div><div><dt>Blocked by safety</dt><dd>{stats.blocked}</dd></div>
        <div><dt>Average cost per draft</dt><dd>{stats.avg_cost===null?'—':money(stats.avg_cost)}</dd></div><div><dt>Average time per draft</dt><dd>{stats.avg_seconds===null?'—':`${Math.round(stats.avg_seconds)} s`}</dd></div>
        <div><dt>Pages passing first review</dt><dd>{reviews.total?`${Math.round(reviews.passed/reviews.total*100)}%`:'—'}</dd></div><div><dt>Average rating</dt><dd>{stats.avg_rating===null?'—':`${stats.avg_rating.toFixed(1)} / 5`}</dd></div><div><dt>Rated usable</dt><dd>{stats.evaluated?`${stats.usable} of ${stats.evaluated}`:'—'}</dd></div>
      </dl></section>
    {unavailable&&<p className="form-notice">{unavailable}</p>}
    <div className="ai-create-actions"><ButtonLink href="/admin/lessons/new"><Sparkles size={17} aria-hidden="true"/>Create a lesson with AI</ButtonLink><ButtonLink variant="secondary" href="/admin/paths/new"><Route size={17} aria-hidden="true"/>Create a path with AI</ButtonLink></div>
    <PilotFlow config={config}/>
    <PromptTemplateEditor initial={overview.promptTemplate}/>
    <PromptTemplateEditor kind="pageTwo" initial={overview.pageTwoTemplate}/>
    <PromptTemplateEditor kind="details" initial={overview.detailsTemplate}/>
    <PathFlow config={config}/>
    <PromptTemplateEditor kind="path" initial={overview.pathTemplate}/>
    <div>
      <section className="studio-section" aria-labelledby="recent-requests"><div className="ai-status-heading"><h2 id="recent-requests">Recent requests</h2><div className="ai-exports"><a className="text-link" href="/api/admin/ai/export?kind=requests" download><Download size={15} aria-hidden="true"/>Requests CSV</a><a className="text-link" href="/api/admin/ai/export?kind=attempts" download><Download size={15} aria-hidden="true"/>Full trace CSV</a></div></div>
        {overview.requests.length===0?<p className="studio-help">No AI lessons or paths yet. Create one to see its costs and history here.</p>:<ul className="ai-request-list">{overview.requests.map(item=><li key={item.id}><div><StatusPill status={item.status}/><span className="studio-lesson-meta">{item.kind==='path'?`Learning path · ${item.input.lessonCount?`${item.input.lessonCount} lessons`:'AI chooses the lessons'} · `:''}{item.kind==='upload'?'From uploaded pages · ':item.kind==='page_edit'?`Redraw of page ${item.input.page} · `:item.kind==='details_refresh'?'Details refresh · ':''}{item.kind==='upload'&&!item.input.ageMin?'':<>{item.topic??'Topic removed'} · Ages {item.input.ageMin}–{item.input.ageMax} · </>}{money(item.cost)}</span></div><Link href={`/admin/ai/${item.id}`}>{item.title??(item.input.goal||item.topic||'Lesson from uploaded pages')}</Link><p>{item.outcome||new Date(item.created_at).toLocaleString('en-GB')}</p></li>)}</ul>}
      </section></div>
  </div>;
}
