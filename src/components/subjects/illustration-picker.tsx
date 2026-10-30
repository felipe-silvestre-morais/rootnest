'use client';
import {SubjectArt} from '../discovery-choices';
import {artKeys,illustrations,type ArtKey} from '@/features/subjects/illustrations';
// Chooses a subject illustration from the library. Radio buttons, so it works with a keyboard.
export function IllustrationPicker({name,value,onChange,legend='Illustration'}:{name:string;value:ArtKey;onChange:(key:ArtKey)=>void;legend?:string}){
  return <fieldset className="illustration-picker"><legend>{legend}</legend><div className="illustration-grid">
    {artKeys.map(key=><label key={key} className="illustration-option" title={illustrations[key]}><input type="radio" name={name} value={key} checked={value===key} onChange={()=>onChange(key)}/>
      <span><span className="illustration-art" aria-hidden="true"><SubjectArt subject={key}/></span><span className="illustration-label">{illustrations[key]}</span></span></label>)}
  </div></fieldset>;
}
