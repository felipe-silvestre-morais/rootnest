'use client';
// The admin's choice of who can use a lesson or path. Parents' own lessons and paths are always free.
export function AccessField({id,kind,value,onChange,lockedFree=false}:{id:string;kind:'lesson'|'path';value:boolean;onChange:(premium:boolean)=>void;lockedFree?:boolean}){
  return <div className="form-field studio-wide is-required"><fieldset className="access-field" aria-describedby={`${id}-help`}>
    <legend>Who can use this {kind}?</legend>
    <div className="access-options">
      <label><input type="radio" name={id} value="free" checked={!value} disabled={lockedFree} onChange={()=>onChange(false)}/> Free</label>
      <label><input type="radio" name={id} value="premium" checked={value} disabled={lockedFree} onChange={()=>onChange(true)}/> Premium</label>
    </div>
    <p id={`${id}-help`} className="field-help">{lockedFree?`${kind==='lesson'?'Lessons':'Paths'} made by parents are always free.`:`Premium ${kind}s are for subscribers. Free ${kind}s are for everyone.`}</p>
  </fieldset></div>;
}
