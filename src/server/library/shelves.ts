import type {Pool} from 'pg';
import {withContentActor} from '../db/content-context';
import {lessonCards,type CatalogueLesson} from '../catalogue/service';
import {pathView,type PathView} from '../paths/service';
export type ShelfCards={lessons:Record<string,CatalogueLesson>;paths:Record<string,PathView>};
// Card details for My Library, as the parent may read them: saved versions stay readable
// after retirement, and a parent's own drafts and private paths are included.
export async function shelfCards(pool:Pool,actor:string,lessons:string[],paths:string[]):Promise<ShelfCards>{return withContentActor(pool,actor,async client=>{
  const cards=await lessonCards(client,lessons),views:Record<string,PathView>={};
  for(const id of paths){const path=await pathView(client,id);if(path)views[id]=path;}
  return {lessons:Object.fromEntries(cards.map(card=>[card.revisionId,card])),paths:views};
});}
