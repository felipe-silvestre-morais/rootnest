'use client';
import {createContext,useContext,useEffect,useState,useSyncExternalStore} from 'react';
import {usePathname} from 'next/navigation';
import {hiddenKey,occasionFrom,previewFrom,previewKey,visibleOccasion,type Occasion} from '@/features/occasions/registry';

// Which occasion theme this visitor sees. Pages are built ahead of time without one; the site's choice arrives from
// /api/occasion after the page loads, and the decorations then fade in on top. They never take up room or change a
// colour, so nothing on the page moves or flashes. The choice is also set as <html data-occasion> for the CSS.
type OccasionState={occasion:Occasion;site:Occasion;hidden:boolean;setHidden:(hidden:boolean)=>void};
const OccasionContext=createContext<OccasionState>({occasion:'none',site:'none',hidden:false,setHidden:()=>{}});
export const useOccasion=()=>useContext(OccasionContext);

const listeners=new Set<()=>void>();
const notify=()=>listeners.forEach(listener=>listener());
function subscribe(listener:()=>void){listeners.add(listener);window.addEventListener('storage',listener);return ()=>{listeners.delete(listener);window.removeEventListener('storage',listener);};}
const readHidden=()=>{try{return localStorage.getItem(hiddenKey)==='1';}catch{return false;}};
const readPreview=()=>{try{return sessionStorage.getItem(previewKey);}catch{return null;}};

export function OccasionProvider({children}:{children:React.ReactNode}){
  const pathname=usePathname(),[site,setSite]=useState<Occasion>('none');
  const hidden=useSyncExternalStore(subscribe,readHidden,()=>false);
  const stored=useSyncExternalStore(subscribe,readPreview,()=>null);
  const preview=stored===null?null:occasionFrom(stored);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch('/api/occasion',{signal:controller.signal}).then(response=>response.ok?response.json():null).then(data=>{if(data)setSite(occasionFrom(data.occasion));}).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  // ?occasion=christmas (or none) previews a theme in this tab only, until the tab is closed.
  useEffect(()=>{
    const asked=previewFrom(location.search);
    if(asked===null)return;
    try{sessionStorage.setItem(previewKey,asked);}catch{}
    notify();
  },[pathname]);
  const occasion=visibleOccasion({site,preview,hidden,pathname});
  useEffect(()=>{
    const root=document.documentElement;
    if(occasion==='none')delete root.dataset.occasion;else root.dataset.occasion=occasion;
  },[occasion]);
  const setHidden=(value:boolean)=>{try{if(value)localStorage.setItem(hiddenKey,'1');else localStorage.removeItem(hiddenKey);}catch{}notify();};
  return <OccasionContext.Provider value={{occasion,site:preview??site,hidden,setHidden}}>{children}</OccasionContext.Provider>;
}
