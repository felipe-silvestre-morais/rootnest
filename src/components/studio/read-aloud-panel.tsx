'use client';
import {useState} from 'react';
import {AudioLines,ChevronDown} from 'lucide-react';
import {narrationLimit} from '@/features/authoring/document';
import {confirmAction} from '@/components/ui/confirm';
import {Button} from '../ui/button';
export type ReadAloudVoice={problem:string|null;usdPerMinute:number;fake:boolean;voice:string};
// Spoken words only: words in [brackets] from older scripts are skipped, not read out.
const spokenWords=(script:string)=>script.replace(/\[[^\]]*\]/g,' ').split(/\s+/).filter(Boolean).length;
// An AI lesson's read-aloud: a compact summary and player, with the long script tucked away until asked for.
export function ReadAloudPanel({revisionId,script,savedScript,initialAudio,voice,disabled,onScript}:{revisionId?:string;script:string;savedScript:string;initialAudio:{fresh:boolean;createdAt:string;mismatch?:boolean}|null;voice:ReadAloudVoice;disabled:boolean;onScript:(value:string)=>void}){
  const [audio,setAudio]=useState(initialAudio?{createdAt:initialAudio.createdAt,script:initialAudio.fresh?savedScript:null,mismatch:!!initialAudio.mismatch}:null),[open,setOpen]=useState(false),[making,setMaking]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const words=spokenWords(script),minutes=Math.max(1,Math.round(words/150)),unsaved=script!==savedScript,stale=!!audio&&audio.script!==savedScript;
  const state=!audio?'No audio yet':stale?'Audio out of date':'Audio ready';
  async function make(){
    const cost=voice.fake?'The test voice makes a short chime, at no cost.':`It costs about ${Math.max(0.01,spokenWords(savedScript)/150*voice.usdPerMinute).toFixed(2)} with OpenAI, in the ${voice.voice} voice, and counts toward this month’s AI budget.`;
    if(!(await confirmAction({title:audio?'Make the audio again?':'Make the read-aloud audio?',message:`${cost} Families hear it once the lesson is published.`,confirmLabel:'Generate audio'})))return;
    setMaking(true);setError('');setMessage('Making the audio. This can take a minute…');
    try{const response=await fetch(`/api/admin/lessons/${revisionId}/read-aloud`,{method:'POST'});const result=await response.json();if(!response.ok)throw new Error(result.message);
      setAudio({createdAt:result.createdAt,script:savedScript,mismatch:!!result.mismatch});setMessage(result.mismatch?'Audio ready, but check it: see the note below the player.':'Audio ready. Play it below to check it.');}
    catch(problem){setMessage('');setError(problem instanceof Error?problem.message:'The audio could not be made. Please try again.');}
    finally{setMaking(false);}
  }
  return <section className="studio-section read-aloud" aria-labelledby="read-aloud-title">
    <div className="read-aloud-head"><h2 id="read-aloud-title"><AudioLines size={22} aria-hidden="true"/>Read-aloud</h2><span className={`status-pill read-aloud-state${audio&&!stale?' is-ready':stale?' is-stale':''}`}>{state}</span></div>
    <p className="studio-help">A friendly voice teaches this lesson to the child. {words?`${words} words, about ${minutes} minute${minutes>1?'s':''}.`:'No script yet.'}</p>
    {audio&&<div className="read-aloud-player"><audio controls preload="none" src={`/api/lessons/${revisionId}/read-aloud?v=${encodeURIComponent(audio.createdAt)}`}>Your browser cannot play this audio.</audio>{audio.mismatch&&!stale&&<p className="field-help read-aloud-warning">The voice may not have read the script word for word. Listen before publishing, and generate it again if it strayed.</p>}{stale&&<p className="field-help">The script changed after this audio was made. Families do not hear it until you generate it again.</p>}</div>}
    <button type="button" className="read-aloud-toggle" aria-expanded={open} aria-controls="read-aloud-script" onClick={()=>setOpen(!open)}><ChevronDown size={17} aria-hidden="true"/>{open?'Hide script':'Show script'}</button>
    {open&&<div className="form-field studio-wide read-aloud-script" id="read-aloud-script"><label htmlFor="read-aloud-text">Read-aloud script</label><textarea id="read-aloud-text" value={script} maxLength={narrationLimit} rows={12} disabled={disabled} onChange={event=>onScript(event.target.value)}/><p className="field-help">Write it as it should be spoken. Words in [brackets] from older scripts are skipped, and [pause] becomes a pause. An ellipsis (…) adds a pause; CAPITALS add emphasis.</p></div>}
    {error&&<p className="form-error" role="alert">{error}</p>}{message&&!error&&<p className="form-notice" role="status">{message}</p>}
    {voice.problem?<p className="form-notice">{voice.problem}</p>:<div className="read-aloud-actions"><Button type="button" variant={audio&&!stale?'secondary':'primary'} disabled={making||!revisionId||!savedScript.trim()||unsaved} onClick={make}><AudioLines size={16} aria-hidden="true"/>{making?'Generating…':audio?'Generate again':'Generate audio'}</Button>{unsaved&&<span className="field-help">Save the lesson first. The audio is made from the saved script.</span>}</div>}
  </section>;
}
