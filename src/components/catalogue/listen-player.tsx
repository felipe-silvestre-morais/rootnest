'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {AudioLines,Pause,Play} from 'lucide-react';

const BARS=44,SPEEDS=[1,0.75,1.25] as const;
const time=(seconds:number)=>{const s=Math.max(0,Math.floor(seconds||0));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
// Bar heights from the lesson id, so each lesson has its own steady shape that never jumps between visits.
function shape(seed:string){
  let h=2166136261;for(const c of seed){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
  return Array.from({length:BARS},(_,i)=>{h^=h<<13;h^=h>>>17;h^=h<<5;const r=((h>>>0)%1000)/1000;return Math.round((0.32+0.5*r*Math.sin(Math.PI*(i+0.5)/BARS)+0.18*Math.sin(i/2.3))*100);});
}

// The lesson's read-aloud audio with Entrello's own controls: no native player, so there is no download button or menu.
export function ListenPlayer({src,seed}:{src:string;seed:string}){
  const audio=useRef<HTMLAudioElement>(null),track=useRef<HTMLDivElement>(null);
  const [playing,setPlaying]=useState(false),[current,setCurrent]=useState(0),[duration,setDuration]=useState(0),[speed,setSpeed]=useState<(typeof SPEEDS)[number]>(1),[failed,setFailed]=useState(false);
  const bars=useMemo(()=>shape(seed),[seed]),progress=duration?current/duration:0;
  useEffect(()=>{if(audio.current)audio.current.playbackRate=speed;},[speed]);
  const toggle=()=>{const a=audio.current;if(!a)return;if(a.paused){setFailed(false);a.play().catch(()=>setFailed(true));}else a.pause();};
  const seekTo=(fraction:number)=>{const a=audio.current;if(!a||!Number.isFinite(a.duration))return;a.currentTime=Math.min(1,Math.max(0,fraction))*a.duration;setCurrent(a.currentTime);};
  const fromPointer=(event:React.PointerEvent)=>{const box=track.current!.getBoundingClientRect();seekTo((event.clientX-box.left)/box.width);};
  const onKey=(event:React.KeyboardEvent)=>{const a=audio.current;if(!a||!duration)return;
    const step={ArrowRight:5,ArrowUp:5,ArrowLeft:-5,ArrowDown:-5,PageUp:15,PageDown:-15}[event.key];
    if(step!==undefined){event.preventDefault();seekTo((a.currentTime+step)/duration);}else if(event.key==='Home'){event.preventDefault();seekTo(0);}else if(event.key==='End'){event.preventDefault();seekTo(1);}};
  const nextSpeed=()=>setSpeed(SPEEDS[(SPEEDS.indexOf(speed)+1)%SPEEDS.length]);
  return <div className={`listen-player${playing?' is-playing':''}`}>
    <audio ref={audio} src={src} preload="metadata" controlsList="nodownload noplaybackrate" onContextMenu={event=>event.preventDefault()}
      onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);setCurrent(0);if(audio.current)audio.current.currentTime=0;}}
      onLoadedMetadata={event=>setDuration(event.currentTarget.duration)} onDurationChange={event=>setDuration(event.currentTarget.duration)}
      onTimeUpdate={event=>setCurrent(event.currentTarget.currentTime)} onError={()=>{setPlaying(false);setFailed(true);}}/>
    <button type="button" className="listen-play" onClick={toggle} aria-label={playing?'Pause the lesson':'Play the lesson'}>{playing?<Pause size={24} fill="currentColor" aria-hidden="true"/>:<Play size={24} fill="currentColor" aria-hidden="true"/>}</button>
    <div className="listen-main">
      <div className="listen-head"><h2 id="listen-title"><AudioLines size={17} aria-hidden="true"/>Listen to this lesson</h2>
        <button type="button" className="listen-speed" onClick={nextSpeed} aria-label={`Playback speed ${speed} times. Change speed`}>{speed}×</button></div>
      <div ref={track} className="listen-track" role="slider" tabIndex={0} aria-label="Lesson audio position" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(current)} aria-valuetext={`${time(current)} of ${time(duration)}`}
        onKeyDown={onKey} onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId);fromPointer(event);}} onPointerMove={event=>{if(event.buttons===1)fromPointer(event);}}>
        {bars.map((height,i)=><span key={i} className={(i+0.5)/BARS<=progress?'is-heard':undefined} style={{height:`${height}%`}}/>)}
      </div>
      <div className="listen-time"><span>{time(current)}</span>{failed?<span role="status" className="listen-error">The audio could not play. Please try again.</span>:<span>{duration?time(duration):'–:––'}</span>}</div>
    </div>
  </div>;
}
