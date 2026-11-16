const labels:Record<string,string>={queued:'Queued',running:'Working',ready_for_review:'Draft ready',blocked:'Blocked',failed:'Failed',budget_stopped:'Budget stop',paused:'Paused'};
// Read-aloud requests make audio, not a draft.
export function StatusPill({status,kind}:{status:string;kind?:string}){return <span className={`status-pill status-${status}`}>{kind==='read_aloud'&&status==='ready_for_review'?'Audio ready':labels[status]??status}</span>;}
export function money(value:number|string|null|undefined){const n=Number(value??0);return n>0&&n<0.01?`$${n.toFixed(4)}`:`$${n.toFixed(2)}`;}
