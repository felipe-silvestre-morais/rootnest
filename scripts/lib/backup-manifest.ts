import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';

// Row counts compared after a restore drill.
export const countedTables=['auth_user','app_profile','subject','topic','lesson','lesson_revision','lesson_page','media_asset','learning_path','path_revision','path_item','saved_lesson','saved_path','resource_review','content_report','editorial_event','path_event','generation_request'];
export type Manifest={format:1;createdAt:string;bucket:string;database:{file:string;bytes:number;sha256:string;migrations:string[];counts:Record<string,number>};media:{key:string;bytes:number;sha256:string}[]};
export async function latestBackup(root:string){
  const folders=(await readdir(root,{withFileTypes:true}).catch(()=>[])).filter(entry=>entry.isDirectory()).map(entry=>entry.name).sort().reverse();
  for(const name of folders){
    try{return {folder:join(root,name),manifest:JSON.parse(await readFile(join(root,name,'manifest.json'),'utf8')) as Manifest};}
    catch{/* An incomplete backup has no manifest; try the previous one. */}
  }
  return null;
}
