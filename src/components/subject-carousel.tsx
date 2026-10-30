'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
// A swipeable row of subjects. Arrows appear only when more subjects are out of view.
export function SubjectCarousel({children}:{children:ReactNode}){
  const track=useRef<HTMLElement>(null),[edges,setEdges]=useState({start:true,end:true});
  useEffect(()=>{
    const element=track.current;if(!element)return;
    const update=()=>setEdges({start:element.scrollLeft<=4,end:element.scrollLeft+element.clientWidth>=element.scrollWidth-4});
    // Keep the chosen subject in view, moving only this row and never the page.
    const chosen=element.querySelector<HTMLElement>('[aria-current="true"]');
    if(chosen)element.scrollLeft=chosen.offsetLeft-element.offsetLeft-(element.clientWidth-chosen.offsetWidth)/2;
    const observer=new ResizeObserver(update);observer.observe(element);element.addEventListener('scroll',update,{passive:true});
    return()=>{observer.disconnect();element.removeEventListener('scroll',update);};
  },[]);
  function move(direction:1|-1){const element=track.current;if(!element)return;const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;element.scrollBy({left:direction*element.clientWidth*.75,behavior:reduced?'auto':'smooth'});}
  return <div className="subject-carousel">
    <button type="button" className="carousel-arrow is-previous" aria-label="Previous subjects" hidden={edges.start} onClick={()=>move(-1)}><ChevronLeft size={20} aria-hidden="true"/></button>
    <nav ref={track} aria-label="Choose a subject" className="subject-grid">{children}</nav>
    <button type="button" className="carousel-arrow is-next" aria-label="More subjects" hidden={edges.end} onClick={()=>move(1)}><ChevronRight size={20} aria-hidden="true"/></button>
  </div>;
}
