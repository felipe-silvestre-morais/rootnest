'use client';
import {usePathname} from 'next/navigation';
import {occasions,showsOccasion} from '@/features/occasions/registry';
import {useOccasion} from './occasion-provider';

// While a theme is on, visitors can hide its decorations in their own browser, and show them again.
export function OccasionToggle(){
  const {site,hidden,setHidden}=useOccasion(),pathname=usePathname();
  if(site==='none'||!showsOccasion(pathname))return null;
  const label=occasions[site].label;
  return <button type="button" className="occasion-toggle" onClick={()=>setHidden(!hidden)}>{hidden?`Show the ${label} decorations`:`Hide the ${label} decorations`}</button>;
}
