'use client';
import {useState} from 'react';
import {agePresets} from '@/features/authoring/document';
export type Topic={id:string;title:string;subject:string;subjectId:string};
export const subjectsOf=(topics:Topic[])=>[...new Map(topics.map(topic=>[topic.subjectId,topic.subject])).entries()];
export const findTopic=(topics:Topic[],subjectId:string,title:string)=>topics.find(topic=>topic.subjectId===subjectId&&topic.title.toLowerCase()===title.trim().toLowerCase());
export const defaultSubject=(topics:Topic[])=>topics.find(topic=>topic.subject==='General')?.subjectId??'';
// A text field with our own suggestion list: pick a topic or keep typing a new one.
function TopicPicker({id,value,options,disabled,onChange}:{id:string;value:string;options:string[];disabled:boolean;onChange:(title:string)=>void}){
  const [open,setOpen]=useState(false),[active,setActive]=useState(-1),search=value.trim().toLowerCase();
  const matches=options.filter(title=>title.toLowerCase().includes(search)),exact=options.some(title=>title.toLowerCase()===search),showing=open&&(matches.length>0||!!search&&!exact);
  function choose(title:string){onChange(title);setOpen(false);setActive(-1);}
  function key(event:React.KeyboardEvent){
    if(event.key==='Escape'&&showing){event.preventDefault();setOpen(false);}
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();setOpen(true);if(matches.length)setActive((active+(event.key==='ArrowDown'?1:matches.length-1))%matches.length);}
    if(event.key==='Enter'&&showing&&matches[active]){event.preventDefault();choose(matches[active]);}
  }
  return <div className="topic-picker"><input id={id} role="combobox" aria-expanded={showing} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={showing&&active>=0?`${id}-${active}`:undefined} value={value} maxLength={80} required disabled={disabled} autoComplete="off" placeholder="Choose or type a topic" onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)} onKeyDown={key} onChange={event=>{onChange(event.target.value);setOpen(true);setActive(-1);}}/>
    <ul id={`${id}-list`} role="listbox" aria-label="Topics" hidden={!showing}>{matches.map((title,index)=><li key={title} id={`${id}-${index}`} role="option" aria-selected={index===active} onMouseDown={event=>{event.preventDefault();choose(title);}}>{title}</li>)}{!!search&&!exact&&<li className="topic-picker-new" role="presentation">New topic: {value.trim()}</li>}</ul></div>;
}
// An age preset, or any window from 3 to 13.
export function AgeFields({prefix,value,onChange}:{prefix:string;value:{min:number;max:number};onChange:(value:{min:number;max:number})=>void}){
  const preset=agePresets.findIndex(item=>item.min===value.min&&item.max===value.max),[custom,setCustom]=useState(preset<0),years=Array.from({length:11},(_,i)=>i+3);
  return <><div className="form-field is-required"><label htmlFor={`${prefix}-age`}>Age</label><select id={`${prefix}-age`} required value={custom?'custom':String(preset)} onChange={event=>{if(event.target.value==='custom'){setCustom(true);return;}setCustom(false);const chosen=agePresets[Number(event.target.value)];onChange({min:chosen.min,max:chosen.max});}}>{agePresets.map((item,index)=><option key={item.label} value={index}>{item.label}</option>)}<option value="custom">Custom ages</option></select></div>
    {custom&&<div className="form-field ai-age-window"><fieldset><legend>Custom ages</legend><label htmlFor={`${prefix}-age-min`}>From</label><select id={`${prefix}-age-min`} value={value.min} onChange={event=>{const min=Number(event.target.value);onChange({min,max:Math.max(min,value.max)});}}>{years.map(year=><option key={year} value={year}>{year}</option>)}</select><label htmlFor={`${prefix}-age-max`}>to</label><select id={`${prefix}-age-max`} value={value.max} onChange={event=>{const max=Number(event.target.value);onChange({min:Math.min(max,value.min),max});}}>{years.map(year=><option key={year} value={year}>{year}</option>)}</select><span>years</span></fieldset></div>}</>;
}
// Subject, then topic. Admins may type a new topic; parents choose from the list.
export function SubjectTopicFields({topics,subjectId,topic,onSubject,onTopic,canAddTopic,prefix}:{topics:Topic[];subjectId:string;topic:string;onSubject:(subjectId:string)=>void;onTopic:(title:string)=>void;canAddTopic:boolean;prefix:string}){
  const options=topics.filter(item=>item.subjectId===subjectId);
  return <><div className="form-field is-required"><label htmlFor={`${prefix}-subject`}>Subject</label><select id={`${prefix}-subject`} value={subjectId} required onChange={event=>onSubject(event.target.value)}><option value="" disabled>Choose a subject</option>{subjectsOf(topics).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></div>
    <div className="form-field is-required"><label htmlFor={`${prefix}-topic`}>Topic</label>{canAddTopic?<><TopicPicker id={`${prefix}-topic`} value={topic} disabled={!subjectId} options={options.map(item=>item.title)} onChange={onTopic}/><p className="field-help">Pick one from the list or type a new one.</p></>:
      <select id={`${prefix}-topic`} value={topic} required disabled={!subjectId} onChange={event=>onTopic(event.target.value)}><option value="" disabled>Choose a topic</option>{options.map(item=><option key={item.id} value={item.title}>{item.title}</option>)}</select>}</div></>;
}
