import {Download} from 'lucide-react';
import {requireAdmin} from '@/server/authoring/http';
import {pilotOverview} from '@/server/ai/service';
import {getPool} from '@/server/db/client';
import {readAiConfig} from '@/config/ai';
import {RequestList} from '@/components/ai/request-list';
export const metadata={title:'AI requests'};
export const dynamic='force-dynamic';
export default async function AiRequestsPage(){
  const actor=await requireAdmin(),overview=await pilotOverview(getPool(),actor.id,readAiConfig());
  return <section className="studio-section" aria-labelledby="recent-requests"><div className="ai-status-heading"><h2 id="recent-requests">Recent requests</h2><div className="ai-exports"><a className="text-link" href="/api/admin/ai/export?kind=requests" download><Download size={15} aria-hidden="true"/>Requests CSV</a><a className="text-link" href="/api/admin/ai/export?kind=attempts" download><Download size={15} aria-hidden="true"/>Full trace CSV</a></div></div>
    <p className="studio-help">The last 50 requests. The CSV files have every request and every call.</p>
    <RequestList requests={overview.requests}/></section>;
}
