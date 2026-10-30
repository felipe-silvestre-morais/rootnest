const labels:Record<string,string>={queued:'Queued',running:'Working',ready_for_review:'Draft ready',blocked:'Blocked',failed:'Failed',budget_stopped:'Budget stop',paused:'Paused'};
export function StatusPill({status}:{status:string}){return <span className={`status-pill status-${status}`}>{labels[status]??status}</span>;}
export function money(value:number|string|null|undefined){const n=Number(value??0);return n>0&&n<0.01?`$${n.toFixed(4)}`:`$${n.toFixed(2)}`;}
