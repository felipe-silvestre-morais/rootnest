/* eslint-disable @next/next/no-img-element -- Watermarked pages are served by the authorised render route. */
'use client';
import {useEffect,useRef,useState} from 'react';
import {Maximize2,Minus,Plus,RotateCcw,X,ZoomIn} from 'lucide-react';

const minZoom=1,maxZoom=6;
type View={zoom:number;x:number;y:number};
const fitted:View={zoom:1,x:0,y:0};
// Opens a lesson page at print resolution, with zoom and pan by mouse, touch or keyboard.
// src may be a function that fetches a fresh, short-lived link when the viewer opens.
export function PageViewer({src,label}:{src:string|(()=>Promise<string>);label:string}){
  const dialog=useRef<HTMLDialogElement>(null),stage=useRef<HTMLDivElement>(null),image=useRef<HTMLImageElement>(null),pointers=useRef(new Map<number,{x:number;y:number}>()),pinch=useRef(0);
  const [open,setOpen]=useState(false),[view,setView]=useState<View>(fitted),[status,setStatus]=useState<'loading'|'ready'|'failed'>('loading'),[url,setUrl]=useState(typeof src==='string'?src:'');
  function show(){setView(fitted);setStatus('loading');setOpen(true);if(typeof src!=='string'){setUrl('');src().then(setUrl,()=>setStatus('failed'));}}
  // Keep the page on screen: it can only be moved by as much as it overflows the stage.
  function clamp(next:View):View{
    const zoom=Math.min(maxZoom,Math.max(minZoom,next.zoom)),box=stage.current,page=image.current;if(!box||!page)return {...next,zoom};
    const limitX=Math.max(0,(page.offsetWidth*zoom-box.clientWidth)/2),limitY=Math.max(0,(page.offsetHeight*zoom-box.clientHeight)/2);
    return {zoom,x:Math.min(limitX,Math.max(-limitX,next.x)),y:Math.min(limitY,Math.max(-limitY,next.y))};
  }
  // Zoom towards a point (from the stage centre) so what is under the cursor stays there.
  function zoomTo(zoom:number,pointX=0,pointY=0){setView(current=>{const target=Math.min(maxZoom,Math.max(minZoom,zoom)),scale=target/current.zoom;return clamp({zoom:target,x:pointX-(pointX-current.x)*scale,y:pointY-(pointY-current.y)*scale});});}
  const fromCentre=(clientX:number,clientY:number)=>{const box=stage.current!.getBoundingClientRect();return {x:clientX-box.left-box.width/2,y:clientY-box.top-box.height/2};};
  useEffect(()=>{
    const box=stage.current;if(!open||!box)return;
    dialog.current?.showModal();
    const wheel=(event:WheelEvent)=>{event.preventDefault();const point=fromCentre(event.clientX,event.clientY);setView(current=>{const target=Math.min(maxZoom,Math.max(minZoom,current.zoom*(event.deltaY<0?1.15:.87))),scale=target/current.zoom;return clamp({zoom:target,x:point.x-(point.x-current.x)*scale,y:point.y-(point.y-current.y)*scale});});};
    box.addEventListener('wheel',wheel,{passive:false});
    return()=>box.removeEventListener('wheel',wheel);
  },[open]);
  function pointerDown(event:React.PointerEvent){event.currentTarget.setPointerCapture(event.pointerId);pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});pinch.current=0;}
  function pointerMove(event:React.PointerEvent){
    const known=pointers.current.get(event.pointerId);if(!known)return;
    const moved={x:event.clientX-known.x,y:event.clientY-known.y};pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const points=[...pointers.current.values()];
    if(points.length===2){const distance=Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y),centre=fromCentre((points[0].x+points[1].x)/2,(points[0].y+points[1].y)/2);if(pinch.current)zoomTo(view.zoom*distance/pinch.current,centre.x,centre.y);pinch.current=distance;return;}
    setView(current=>clamp({...current,x:current.x+moved.x,y:current.y+moved.y}));
  }
  function pointerUp(event:React.PointerEvent){pointers.current.delete(event.pointerId);pinch.current=0;}
  function key(event:React.KeyboardEvent){
    const step=60,moves:Record<string,[number,number]>={ArrowLeft:[step,0],ArrowRight:[-step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};
    if(moves[event.key]){event.preventDefault();const [x,y]=moves[event.key];setView(current=>clamp({...current,x:current.x+x,y:current.y+y}));}
    else if(event.key==='+'||event.key==='=')zoomTo(view.zoom*1.25);else if(event.key==='-')zoomTo(view.zoom*.8);else if(event.key==='0')setView(fitted);
  }
  const close=()=>dialog.current?.close();
  return <>
    <button type="button" className="page-viewer-open" onClick={show} aria-label={`See ${label} full size`}><span className="page-viewer-hint"><ZoomIn size={16} aria-hidden="true"/>See it full size</span></button>
    {open&&<dialog ref={dialog} className="page-viewer" aria-label={label} onClose={()=>setOpen(false)} onKeyDown={key}>
      <div className="page-viewer-bar"><p>{label}</p><div className="page-viewer-tools">
        <button type="button" aria-label="Zoom out" disabled={view.zoom<=minZoom} onClick={()=>zoomTo(view.zoom*.8)}><Minus size={18} aria-hidden="true"/></button>
        <span aria-live="polite">{Math.round(view.zoom*100)}%</span>
        <button type="button" aria-label="Zoom in" disabled={view.zoom>=maxZoom} onClick={()=>zoomTo(view.zoom*1.25)}><Plus size={18} aria-hidden="true"/></button>
        <button type="button" aria-label="Fit to screen" onClick={()=>setView(fitted)}>{view.zoom>1?<RotateCcw size={18} aria-hidden="true"/>:<Maximize2 size={18} aria-hidden="true"/>}</button>
        <button type="button" aria-label="Close" onClick={close}><X size={20} aria-hidden="true"/></button></div></div>
      <div ref={stage} className={`page-viewer-stage${view.zoom>1?' is-zoomed':''}`} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onDoubleClick={event=>{const point=fromCentre(event.clientX,event.clientY);if(view.zoom>1)setView(fitted);else zoomTo(2.5,point.x,point.y);}}>
        {status==='loading'&&<p className="page-viewer-note">Preparing the full page…</p>}{status==='failed'&&<p className="page-viewer-note">This page could not be opened. Please close and try again.</p>}
        {url&&<img ref={image} src={url} alt={label} draggable={false} hidden={status==='failed'} onLoad={()=>setStatus('ready')} onError={()=>setStatus('failed')} style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.zoom})`}}/>}
      </div>
      <p className="page-viewer-help">Scroll or pinch to zoom, drag to move. Double-click to zoom in or back out.</p>
    </dialog>}
  </>;
}
