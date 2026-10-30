import Link from 'next/link';
import {Gauge} from 'lucide-react';
import {requireReviewer} from '@/server/authoring/http';
import {getPool} from '@/server/db/client';
import {catalogueCoverage,coverageGaps,coverageTargets} from '@/server/beta/coverage';
import {funnelEvents,funnelTotals,type FunnelEvent} from '@/server/beta/funnel';
import {moderationQueue} from '@/server/community/service';
export const metadata={title:'Beta readiness'};
export const dynamic='force-dynamic';
export default async function BetaPage(){
  const actor=await requireReviewer(),pool=getPool();
  const [coverage,funnel,queue]=await Promise.all([catalogueCoverage(pool),funnelTotals(pool,actor.id,14),moderationQueue(pool,actor.id)]);
  const gaps=coverageGaps(coverage),days=[...new Set(funnel.map(row=>row.day))];
  const total=(day:string,event:FunnelEvent)=>funnel.find(row=>row.day===day&&row.event===event)?.total??0;
  const sum=(event:FunnelEvent)=>funnel.filter(row=>row.event===event).reduce((n,row)=>n+row.total,0);
  const openReports=queue.reports.filter(report=>report.status==='open').length;
  return <div className="container studio-page"><header className="studio-title"><div><Link className="text-link" href="/admin">← Control centre</Link><h1>Beta readiness</h1><p>Is there enough for every age, and is anything waiting for us? Totals only: no visitor is identified.</p></div><span className="studio-book"><Gauge size={42} aria-hidden="true"/></span></header>
    <div className="beta-stats">
      <p><strong>{coverage.lessons}</strong> published lessons</p><p><strong>{coverage.paths}</strong> learning paths</p>
      <p><strong>{openReports}</strong> open {openReports===1?'report':'reports'} <Link className="text-link" href="/admin/moderation">Moderate</Link></p>
      <p><strong>{queue.held.length}</strong> {queue.held.length===1?'comment':'comments'} to check</p>
    </div>
    <section className="studio-section" aria-labelledby="coverage-title"><h2 id="coverage-title">Coverage by age</h2>
      {gaps.length?<ul className="beta-gaps">{gaps.map(gap=><li key={gap}>{gap}</li>)}</ul>:<p className="form-notice">Every age from 3 to 13 has at least {coverageTargets.lessonsPerAge} lessons and a learning path.</p>}
      <div className="table-scroll" role="region" aria-label="Coverage by age" tabIndex={0}><table className="beta-table"><caption className="sr-only">Published lessons and paths that include each age</caption><thead><tr><th scope="col">Age</th><th scope="col">Lessons</th><th scope="col">Paths</th></tr></thead>
        <tbody>{coverage.ages.map(row=><tr key={row.age}><th scope="row">{row.age}</th><td>{row.lessons}</td><td>{row.paths}</td></tr>)}</tbody></table></div>
      <p className="studio-help">Play-based lessons for ages 3–5: {coverage.playBasedEarlyYears}.</p></section>
    <section className="studio-section" aria-labelledby="subjects-title"><h2 id="subjects-title">Coverage by subject</h2>
      <div className="table-scroll" role="region" aria-label="Coverage by subject" tabIndex={0}><table className="beta-table"><thead><tr><th scope="col">Subject</th><th scope="col">Lessons</th><th scope="col">Paths</th></tr></thead>
        <tbody>{coverage.subjects.map(row=><tr key={row.id}><th scope="row">{row.name}</th><td>{row.lessons}</td><td>{row.paths}</td></tr>)}</tbody></table></div></section>
    <section className="studio-section" aria-labelledby="funnel-title"><h2 id="funnel-title">The last 14 days</h2><p className="studio-help">Daily totals (UTC). Browsers that send Global Privacy Control or Do Not Track are not counted, so these are a lower bound.</p>
      <div className="table-scroll" role="region" aria-label="Daily totals" tabIndex={0}><table className="beta-table"><thead><tr><th scope="col">Event</th><th scope="col">14 days</th>{days.map(day=><th scope="col" key={day}>{day.slice(5)}</th>)}</tr></thead>
        <tbody>{(Object.keys(funnelEvents) as FunnelEvent[]).map(event=><tr key={event}><th scope="row">{funnelEvents[event]}</th><td><strong>{sum(event)}</strong></td>{days.map(day=><td key={day}>{total(day,event)}</td>)}</tr>)}</tbody></table></div></section>
  </div>;
}
