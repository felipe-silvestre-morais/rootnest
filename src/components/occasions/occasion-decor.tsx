'use client';
import type {ComponentType} from 'react';
import type {Occasion,OccasionId} from '@/features/occasions/registry';
import {ChristmasBanner,ChristmasFooter,ChristmasGarland,ChristmasHangers,ChristmasHat,ChristmasPreview} from './christmas';
import {useOccasion} from './occasion-provider';

// The places on the page a theme can decorate. A theme leaves out any it does not need.
export type OccasionSlot='garland'|'hangers'|'logo'|'banner'|'footer';
const pieces:Record<OccasionId,{preview:ComponentType}&Partial<Record<OccasionSlot,ComponentType>>>={
  christmas:{garland:ChristmasGarland,hangers:ChristmasHangers,logo:ChristmasHat,banner:ChristmasBanner,footer:ChristmasFooter,preview:ChristmasPreview}
};

// Draws the current theme's piece for one place, or nothing. Always decoration: hidden from screen readers,
// never clickable, positioned over the page so it takes no room.
export function OccasionDecor({slot}:{slot:OccasionSlot}){
  const {occasion}=useOccasion();
  const Piece=occasion==='none'?undefined:pieces[occasion][slot];
  return Piece?<span className={`occasion-decor occasion-${slot}`} aria-hidden="true"><Piece/></span>:null;
}

export function OccasionPreview({occasion}:{occasion:Occasion}){
  if(occasion==='none')return <svg viewBox="0 0 64 64" width="56" height="56"><rect x="10" y="14" width="44" height="36" rx="8" fill="#f3f3ff" stroke="#c9c7db" strokeWidth="2"/><path d="M20 26h24M20 34h16" stroke="#c9c7db" strokeWidth="3" strokeLinecap="round"/></svg>;
  const Preview=pieces[occasion].preview;return <Preview/>;
}
