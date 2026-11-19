import Link from 'next/link';
import {Route,Sparkles} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {aiConfigFor,pilotOverview} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {PilotControl} from '@/components/ai/pilot-controls';
import {RequestList} from '@/components/ai/request-list';
import {ButtonLink} from '@/components/ui/button';
import {money} from '@/components/ai/status';
import {readVoiceConfig} from '@/config/voice';
import {voiceConfigFor} from '@/server/voice/service';
export const metadata={title:'AI pilot'};
export const dynamic='force-dynamic';
// The overview: is the pilot on, what has it cost this month, and the latest requests.
export default async function AiPilotPage(){
  const actor=await requireAdmin(),config=await aiConfigFor(getPool(),actor.id,readAiConfig());
  const overview=await pilotOverview(getPool(),actor.id,config),voice=await voiceConfigFor(getPool(),actor.id,readVoiceConfig());
  const {stats}=overview,used=Math.min(100,Math.round(overview.monthSpend/Math.max(config.monthlyBudgetUsd,0.000001)*100));
  const unavailable=config.problem??(!config.enabled?'The AI pilot is switched off. Set AI_PILOT_ENABLED=true to queue lessons.':overview.paused?'The AI pilot is paused. Resume it to queue lessons.':null);
  return <>
    {unavailable&&<p className="form-notice">{unavailable}</p>}
    <div className="ai-create-actions"><ButtonLink href="/admin/lessons/new"><Sparkles size={17} aria-hidden="true"/>Create a lesson with AI</ButtonLink><ButtonLink variant="secondary" href="/admin/paths/new"><Route size={17} aria-hidden="true"/>Create a path with AI</ButtonLink></div>
    <section className="studio-section ai-status" aria-labelledby="pilot-status"><div className="ai-status-heading"><h2 id="pilot-status">Pilot status</h2><PilotControl paused={overview.paused}/></div>
      <p className="ai-config">Provider <strong>{config.provider}</strong> · images {config.models.image} ({config.imageQuality}) · details {config.models.text} · safety checks {config.models.moderation} · read-aloud {voice.provider==='fake'?'test voice':`${voice.model} (${voice.voice})`} · <Link className="text-link" href="/admin/ai/models">Change models</Link></p>
      <div className="ai-budget"><div className="ai-budget-label"><span>This month</span><strong>{money(overview.monthSpend)} of {money(config.monthlyBudgetUsd)}</strong></div><div className="ai-meter" role="meter" aria-label="Monthly AI budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}><span style={{width:`${used}%`}}/></div><p className="field-help">Each request is capped at {money(config.requestMaxUsd)}. Costs come from reported usage at configured prices; check them against the provider dashboard.</p></div>
      <dl className="metric-list">
        <div><dt>Requests</dt><dd>{stats.total}</dd></div><div><dt>Drafts ready</dt><dd>{stats.ready}</dd></div><div><dt>Read-aloud audio</dt><dd>{stats.audio}</dd></div><div><dt>Blocked by safety</dt><dd>{stats.blocked}</dd></div>
        <div><dt>Average cost per draft</dt><dd>{stats.avg_cost===null?'—':money(stats.avg_cost)}</dd></div><div><dt>Average time per draft</dt><dd>{stats.avg_seconds===null?'—':`${Math.round(stats.avg_seconds)} s`}</dd></div>
        <div><dt>Average rating</dt><dd>{stats.avg_rating===null?'—':`${stats.avg_rating.toFixed(1)} / 5`}</dd></div><div><dt>Rated usable</dt><dd>{stats.evaluated?`${stats.usable} of ${stats.evaluated}`:'—'}</dd></div>
      </dl></section>
    <section className="studio-section" aria-labelledby="latest-requests"><div className="ai-status-heading"><h2 id="latest-requests">Latest requests</h2>{overview.requests.length>5&&<Link className="text-link" href="/admin/ai/requests">See all requests</Link>}</div>
      <RequestList requests={overview.requests.slice(0,5)}/></section>
  </>;
}
