import Link from 'next/link';
import {StatusPill,money} from './status';
type Request={id:string;kind:string;status:string;input:Record<string,unknown>&{lessonCount?:number;page?:number;ageMin?:number;ageMax?:number;goal?:string};cost:number;created_at:string;outcome:string;title:string|null;topic:string|null;text_model?:string|null;image_model?:string|null;image_quality?:string|null;voice_model?:string|null;voice_name?:string|null};
// The models a request was made with; older requests without them show nothing.
const modelText=(item:Request)=>[item.text_model,item.image_model&&`${item.image_model}${item.image_quality?` (${item.image_quality})`:''}`,item.voice_model&&`${item.voice_model}${item.voice_name?` (${item.voice_name})`:''}`].filter(Boolean).join(' · ');
const kindText=(item:Request)=>item.kind==='path'?`Learning path · ${item.input.lessonCount?`${item.input.lessonCount} lessons`:'AI chooses the lessons'} · `:item.kind==='path_cover'?'Path cover · ':item.kind==='upload'?'From uploaded pages · ':item.kind==='page_edit'?`Redraw of page ${item.input.page} · `:item.kind==='details_refresh'?'Details refresh · ':item.kind==='read_aloud'?'Read-aloud audio · ':'';
// AI requests, newest first, each linking to its full trace.
export function RequestList({requests}:{requests:Request[]}){
  if(!requests.length)return <p className="studio-help">No AI lessons, paths or audio yet. Create one to see its costs and history here.</p>;
  return <ul className="ai-request-list">{requests.map(item=><li key={item.id}><div><StatusPill status={item.status} kind={item.kind}/><span className="studio-lesson-meta">{kindText(item)}{item.kind==='path_cover'||item.kind==='upload'&&!item.input.ageMin?'':<>{item.topic??'Topic removed'} · Ages {item.input.ageMin}–{item.input.ageMax} · </>}{money(item.cost)}</span></div><Link href={`/admin/ai/${item.id}`}>{item.title??(item.input.goal||item.topic||(item.kind==='upload'?'Lesson from uploaded pages':'AI request'))}</Link><p>{item.outcome||new Date(item.created_at).toLocaleString('en-GB')}</p>{modelText(item)&&<p className="ai-request-models">{modelText(item)}</p>}</li>)}</ul>;
}
