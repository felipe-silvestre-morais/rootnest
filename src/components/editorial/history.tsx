import {withdrawalCategories,type WithdrawalCategory} from '@/features/editorial/checklist';

const actions:Record<string,string>={submitted:'Submitted for review',returned:'Returned to draft by the author',changes_requested:'Changes requested',rejected:'Rejected',approved:'Approved',published:'Published',unpublished:'Unpublished',withdrawn:'Withdrawn',reinstated:'Reinstated'};
export function revisionState(status:string,visibility:string){
  if(status==='approved') return visibility==='public'?{label:'Published',tone:'ready_for_review'}:{label:'Approved, private',tone:'running'};
  return {label:{draft:'Draft',pending:'Waiting for review',rejected:'Rejected',withdrawn:'Withdrawn'}[status]??status,tone:status==='pending'?'paused':status==='draft'?'queued':'blocked'};
}
export function RevisionStatus({status,visibility}:{status:string;visibility:string}){const state=revisionState(status,visibility);return <span className={`status-pill status-${state.tone}`}>{state.label}</span>;}

type Event={id:string;revision_number:number;action:string;reason:string;category:string;self_review:boolean;by_me:boolean;created_at:string;checklist:Record<string,boolean>;sources:{title:string}[];to_visibility:string};
export function EditorialHistory({events}:{events:Event[]}){
  if(!events.length) return <p className="field-help">No decisions yet.</p>;
  return <ol className="editorial-history">{events.map(event=><li key={event.id}>
    <p><strong>{actions[event.action]??event.action}</strong>{event.action==='approved'&&event.to_visibility==='public'?' and published':''} · revision {event.revision_number}</p>
    <p className="history-meta">{event.by_me?'You':'Another account'} · {new Date(event.created_at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}{event.self_review&&<span className="status-pill status-paused">Self-review</span>}</p>
    {event.category&&<p>Category: {withdrawalCategories[event.category as WithdrawalCategory]??event.category}</p>}
    {event.reason&&<p className="history-reason">“{event.reason}”</p>}
    {event.action==='approved'&&<p className="history-meta">Checklist confirmed · {event.sources.length?`${event.sources.length} source${event.sources.length>1?'s':''}: ${event.sources.map(source=>source.title).join('; ')}`:'no factual sources needed'}</p>}
  </li>)}</ol>;
}
