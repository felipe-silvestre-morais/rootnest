import type {Pool} from 'pg';
import {ContentError} from '@/features/authoring/document';
import {isOccasionId,occasionFrom,type Occasion} from '@/features/occasions/registry';
import {withContentActor} from '../db/content-context';
import {assertAdmin} from '../authoring/service';
import {sharedCache} from '../cache/shared';

// The site-wide occasion theme (migration 0064). Every page asks for it, and it looks the same to everyone, so it is
// shared for a few seconds. Saving clears this process's copy; other processes catch up within `freshMs`.
const cache=sharedCache<Occasion>({freshMs:15_000,staleMs:60_000,maxEntries:1});

export async function readOccasion(pool:Pool):Promise<Occasion>{
  return withContentActor(pool,null,async client=>occasionFrom((await client.query('SELECT occasion FROM site_occasion')).rows[0]?.occasion));
}
export const siteOccasion=(pool:Pool)=>cache.get('site',()=>readOccasion(pool));

export async function adminOccasion(pool:Pool,actor:string){
  return withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    const row=(await client.query('SELECT occasion,updated_at FROM site_occasion')).rows[0];
    return {occasion:occasionFrom(row?.occasion),updatedAt:row?new Date(row.updated_at).toISOString():null};
  });
}

// "none" turns the theme off. The database records who changed it (app_actor, never a form value).
export async function setOccasion(pool:Pool,actor:string,value:unknown):Promise<Occasion>{
  if(value!=='none'&&!isOccasionId(value))throw new ContentError('Choose one of the themes on this page.');
  await withContentActor(pool,actor,async client=>{
    await assertAdmin(client);
    await client.query('UPDATE site_occasion SET occasion=$1,updated_by=app_actor(),updated_at=now()',[value]);
  });
  cache.clear();
  return value;
}
