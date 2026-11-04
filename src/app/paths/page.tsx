import {redirect} from 'next/navigation';
// Learning paths are a tab of Explore; old addresses keep their choices.
export default async function PathsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const query=new URLSearchParams({view:'paths'});
  for(const [key,value] of Object.entries(await searchParams))if(key!=='view'&&typeof value==='string')query.set(key,value);
  redirect(`/explore?${query}#lessons`);
}
