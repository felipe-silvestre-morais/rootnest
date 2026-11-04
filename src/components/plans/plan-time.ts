'use client';
import {useSyncExternalStore} from 'react';
import {dayKey} from '@/features/plans/calendar';
import type {PlanEntry} from '@/server/plans/service';
import type {Assignment} from '@/server/plans/progress';

export type CalendarItem=Assignment&{from:string|null};
const subscribe=()=>()=>{};
// "Today" belongs to the family's device; the server's date only fills the first paint.
export const useToday=(serverToday:string)=>useSyncExternalStore(subscribe,()=>dayKey(),()=>serverToday);
export const calendarItems=(entries:PlanEntry[]):CalendarItem[]=>entries.flatMap(entry=>entry.assignments.filter(item=>!item.retired).map(item=>({...item,from:entry.kind==='path'?entry.title:null})));
export const lessonHref=(item:Assignment)=>item.draft?`/my-lessons/${item.revisionId}`:`/lesson-revisions/${item.revisionId}`;
