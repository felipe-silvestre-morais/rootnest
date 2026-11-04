'use client';
import {useState} from 'react';
import {X} from 'lucide-react';
import {normalizeTag,tagLimit,tagPattern} from '@/features/authoring/document';
// Comma or Enter adds a tag. Parents search and browse by them.
export function TagField({id,tags,onChange,help}:{id:string;tags:string[];onChange:(tags:string[])=>void;help:string}){
  const [draft,setDraft]=useState(''),[problem,setProblem]=useState('');
  function add(){const tag=normalizeTag(draft);setProblem('');if(!tag)return;if(!tagPattern.test(tag))return setProblem('Use 2–40 letters and numbers.');if(tags.includes(tag)){setDraft('');return;}if(tags.length>=tagLimit)return setProblem(`Use up to ${tagLimit} tags.`);onChange([...tags,tag]);setDraft('');}
  return <div className="form-field studio-wide is-required"><label htmlFor={id}>Tags</label>
    {tags.length>0&&<ul className="tag-editor">{tags.map(tag=><li key={tag}>{tag}<button type="button" aria-label={`Remove tag ${tag}`} onClick={()=>onChange(tags.filter(item=>item!==tag))}><X size={13} aria-hidden="true"/></button></li>)}</ul>}
    <input id={id} value={draft} maxLength={40} disabled={tags.length>=tagLimit} onChange={event=>setDraft(event.target.value.replace(/,/g,''))} onBlur={add} onKeyDown={event=>{if(event.key==='Enter'||event.key===','){event.preventDefault();add();}}}/>
    {problem&&<p className="form-error" role="alert">{problem}</p>}<p className="field-help">{tags.length} of {tagLimit}. {help}</p></div>;
}
