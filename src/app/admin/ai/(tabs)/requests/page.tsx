import Link from 'next/link';
import {Download} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {REQUEST_KINDS,REQUEST_STATUSES,readRequestFilters,requestAnalytics} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {RequestList} from '@/components/ai/request-list';
import {money} from '@/components/ai/status';
import {Button} from '@/components/ui/button';
export const metadata={title:'AI requests'};
export const dynamic='force-dynamic';
const seconds=(ms:number|null)=>ms===null?'—':`${Math.round(ms/1000)} s`;
// Every request, or only some: by model, kind, status, image quality and dates. With no filters the numbers match the overview.
export default async function AiRequestsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const actor=await requireAdmin(),filters=readRequestFilters(await searchParams);
  const {stats,byModel,requests,models}=await requestAnalytics(getPool(),actor.id,readAiConfig(),filters),filtering=Object.values(filters).some(Boolean);
  const finished=filters.kind?REQUEST_KINDS[filters.kind].toLowerCase():'new lessons';
  return <>
    <section className="studio-section" aria-labelledby="request-filters-title"><div className="ai-status-heading"><h2 id="request-filters-title">Requests</h2>
      <div className="ai-exports"><a className="text-link" href="/api/admin/ai/export?kind=requests" download><Download size={15} aria-hidden="true"/>Requests CSV</a><a className="text-link" href="/api/admin/ai/export?kind=attempts" download><Download size={15} aria-hidden="true"/>Calls CSV</a></div></div>
      <form className="ai-filters" method="get">
        <div className="form-field"><label htmlFor="filter-model">Model</label><select id="filter-model" name="model" defaultValue={filters.model??''}><option value="">All models</option>{models.map(model=><option key={model} value={model}>{model}</option>)}</select></div>
        <div className="form-field"><label htmlFor="filter-kind">Request type</label><select id="filter-kind" name="kind" defaultValue={filters.kind??''}><option value="">All types</option>{Object.entries(REQUEST_KINDS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
        <div className="form-field"><label htmlFor="filter-status">Status</label><select id="filter-status" name="status" defaultValue={filters.status??''}><option value="">Any status</option>{Object.entries(REQUEST_STATUSES).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
        <div className="form-field"><label htmlFor="filter-quality">Image quality</label><select id="filter-quality" name="quality" defaultValue={filters.quality??''}><option value="">Any quality</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div>
        <div className="form-field"><label htmlFor="filter-from">From</label><input id="filter-from" name="from" type="date" defaultValue={filters.from??''}/></div>
        <div className="form-field"><label htmlFor="filter-to">To</label><input id="filter-to" name="to" type="date" defaultValue={filters.to??''}/></div>
        <div className="button-row"><Button type="submit">Apply filters</Button>{filtering&&<Link className="text-link" href="/admin/ai/requests">Clear filters</Link>}</div>
      </form>
      <h3 className="ai-subheading">{filtering?'Filtered requests':'All requests'}</h3>
      <dl className="metric-list">
        <div><dt>Requests</dt><dd>{stats.total}</dd></div><div><dt>Drafts ready</dt><dd>{stats.ready}</dd></div><div><dt>Read-aloud audio</dt><dd>{stats.audio}</dd></div><div><dt>Blocked by safety</dt><dd>{stats.blocked}</dd></div><div><dt>Failed or stopped</dt><dd>{stats.failed}</dd></div>
        <div><dt>Total cost</dt><dd>{money(stats.spend)}</dd></div>
        <div><dt>Average cost, finished {finished}</dt><dd>{stats.avg_cost===null?'—':money(stats.avg_cost)}</dd></div><div><dt>Average time, finished {finished}</dt><dd>{stats.avg_seconds===null?'—':`${Math.round(stats.avg_seconds)} s`}</dd></div>
        <div><dt>Average rating</dt><dd>{stats.avg_rating===null?'—':`${stats.avg_rating.toFixed(1)} / 5`}</dd></div><div><dt>Rated usable</dt><dd>{stats.evaluated?`${stats.usable} of ${stats.evaluated}`:'—'}</dd></div>
      </dl></section>
    <section className="studio-section" aria-labelledby="by-model-title"><h2 id="by-model-title">By model</h2>
      <p className="studio-help">Each model the filtered requests used. A lesson uses a text and an image model, so it counts in both rows; read-aloud audio has a voice row per voice. Cost and time are per successful call.</p>
      {byModel.length?<div className="ai-table-wrap"><table className="ai-model-table"><thead><tr><th scope="col">Model</th><th scope="col">Requests</th><th scope="col">Drafts ready</th><th scope="col">Blocked</th><th scope="col">Failed</th><th scope="col">Calls</th><th scope="col">Average cost a call</th><th scope="col">Total cost</th><th scope="col">Average time a call</th><th scope="col">Rating</th><th scope="col">Rated usable</th></tr></thead>
        <tbody>{byModel.map(row=><tr key={`${row.role}-${row.model}-${row.quality}`}><th scope="row">{row.model}<small>{row.role==='image'?`Images${row.quality?` · ${row.quality}`:''}`:row.role==='voice'?`Voice${row.quality?` · ${row.quality}`:''}`:'Text'}</small></th>
          <td>{row.requests}</td><td>{row.ready}</td><td>{row.blocked}</td><td>{row.failed}</td><td>{row.calls}</td><td>{row.avg_cost===null?'—':money(row.avg_cost)}</td><td>{money(row.total_cost)}</td><td>{seconds(row.avg_ms)}</td>
          <td>{row.avg_rating===null?'—':`${row.avg_rating.toFixed(1)} / 5`}</td><td>{row.evaluated?`${row.usable} of ${row.evaluated}`:'—'}</td></tr>)}</tbody></table></div>
        :<p className="studio-help">No requests match these filters.</p>}</section>
    <section className="studio-section" aria-labelledby="recent-requests"><h2 id="recent-requests">{filtering?'Matching requests':'Recent requests'}</h2>
      <p className="studio-help">The latest 50{filtering?' that match':''}. The CSV files have every request and every call.</p>
      <RequestList requests={requests}/></section>
  </>;
}
