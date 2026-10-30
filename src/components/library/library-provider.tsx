'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {authClient} from '@/lib/auth-client';
import type {LibraryItem} from '@/server/library/service';
type State={authenticated:boolean;ready:boolean;items:LibraryItem[];reload:()=>Promise<void>};
const Context=createContext<State>({authenticated:false,ready:false,items:[],reload:async()=>{}});
export function LibraryProvider({children}:{children:ReactNode}){
  const {data:session}=authClient.useSession(),actor=session?.user.id;
  const [state,setState]=useState<{actor:string;items:LibraryItem[]}>({actor:'',items:[]});
  async function reload(){if(!actor)return;const response=await fetch('/api/library',{cache:'no-store'});if(response.ok)setState({actor,items:await response.json()});}
  useEffect(()=>{if(!actor)return;const controller=new AbortController();void fetch('/api/library',{cache:'no-store',signal:controller.signal}).then(async response=>{if(response.ok)setState({actor,items:await response.json()});}).catch(()=>{});return()=>controller.abort();},[actor]);
  return <Context.Provider value={{authenticated:!!actor,ready:!!actor&&state.actor===actor,items:state.actor===actor?state.items:[],reload}}>{children}</Context.Provider>;
}
export const useLibrary=()=>useContext(Context);
