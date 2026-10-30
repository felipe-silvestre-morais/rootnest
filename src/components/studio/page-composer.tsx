'use client';
import {useState} from 'react';
import {FileImage,ArrowUpDown,Plus,Upload} from 'lucide-react';
import type {LessonPage} from '@/features/authoring/document';
import {Button} from '../ui/button';
import {AssetImage} from './asset-image';
export type StudioAsset={id:string;filename:string;width:number;height:number;origin:string;rights:string;licence:string};
export function PageComposer({pages,assets,onChange,onAssets,onNotice,onError,disabled,legacyCount=0,onWorking}:{pages:LessonPage[];assets:StudioAsset[];onChange:(pages:LessonPage[])=>void;onAssets:(assets:StudioAsset[])=>void;onNotice:(message:string)=>void;onError:(message:string)=>void;disabled:boolean;legacyCount?:number;onWorking:(working:boolean)=>void}){
  const [undo,setUndo]=useState<LessonPage|null>(null);
  return <section className="studio-section page-composer"><h2>Your lesson pages</h2><p className="studio-help">Each page is one complete image, with its text, activities and design already included. Upload a page or choose a file you uploaded earlier.</p>
    {legacyCount>0&&<p className="form-notice">This lesson has pages from the earlier editor. Upload complete page images to replace them. The earlier content is preserved in your account export.</p>}
    <div className="page-slot-list">{pages.map((page,index)=><PageSlot key={`${index}-${page.assetId}`} index={index} page={page} assets={assets} disabled={disabled} onWorking={onWorking} onNotice={onNotice} onError={onError} onChange={next=>onChange(pages.map((item,i)=>i===index?next:item))} onUploaded={asset=>onAssets([asset,...assets])}/>)}</div>
    <div className="page-compose-actions">{pages.length===1?<Button type="button" variant="secondary" disabled={disabled} onClick={()=>{setUndo(null);onChange([...pages,{assetId:'',alt:''}]);}}><Plus size={17} aria-hidden="true"/>Add a second page</Button>:<><Button type="button" variant="secondary" disabled={disabled} onClick={()=>{setUndo(null);onChange([pages[1],pages[0]]);}}><ArrowUpDown size={17} aria-hidden="true"/>Swap page order</Button><button type="button" disabled={disabled} className="text-link" onClick={()=>{setUndo(pages[1]);onChange([pages[0]]);}}>Remove second page</button></>}{undo&&pages.length===1&&<button type="button" disabled={disabled} className="text-link" onClick={()=>{onChange([pages[0],undo]);setUndo(null);}}>Undo page removal</button>}</div>
    <p className="field-help">Uploaded or AI-generated files use the same page format. AI generation will be added in the AI milestone.</p>
  </section>;
}
function PageSlot({index,page,assets,onChange,onUploaded,onNotice,onError,disabled,onWorking}:{index:number;page:LessonPage;assets:StudioAsset[];onChange:(page:LessonPage)=>void;onUploaded:(asset:StudioAsset)=>void;onNotice:(message:string)=>void;onError:(message:string)=>void;disabled:boolean;onWorking:(working:boolean)=>void}){
  const [file,setFile]=useState<File|null>(null),[origin,setOrigin]=useState('human'),[rights,setRights]=useState(''),[licence,setLicence]=useState(''),[busy,setBusy]=useState(false);
  const number=index+1,id=`page-${number}`,selected=assets.find(asset=>asset.id===page.assetId);
  async function upload(){
    if(!file){onError(`Page ${number}: choose a PNG, JPEG or WebP image.`);return;}
    if(file.size>8*1024*1024){onError(`Page ${number}: choose an image up to 8 MB.`);return;}
    if(!rights.trim()||!licence.trim()){onError(`Page ${number}: add the source, rights and licence.`);return;}
    setBusy(true);onWorking(true);onError('');
    try{const response=await fetch('/api/media',{method:'POST',headers:{'Content-Type':file.type,'x-asset-metadata':encodeURIComponent(JSON.stringify({name:file.name,origin,rights,licence}))},body:file});const result=await response.json();if(!response.ok)throw new Error(result.message);
      onUploaded({id:result.id,filename:result.name,width:result.width,height:result.height,origin,rights,licence});onChange({...page,assetId:result.id});onNotice(`Page ${number} uploaded. Add a page description and save your draft.`);
    }catch(error){onError(error instanceof Error?error.message:'Upload failed. Your previous page is unchanged.');}finally{setBusy(false);onWorking(false);}
  }
  return <section className="page-image-slot" aria-label={`Page ${number}`}><div className="page-slot-heading"><span className="page-number-badge"><FileImage size={20} aria-hidden="true"/></span><div><h3>Page {number}</h3><p>{selected?`${selected.filename} · ${selected.width} × ${selected.height}`:'Add the complete page image'}</p></div></div>
    {page.assetId?<div className="page-file-thumbnail"><AssetImage key={page.assetId} id={page.assetId} alt={page.alt}/></div>:<div className="page-upload-placeholder"><FileImage size={36} aria-hidden="true"/><p>Your whole page goes here.</p><span>PNG, JPEG or WebP · up to 8 MB</span></div>}
    <fieldset disabled={disabled||busy}><legend className="sr-only">Page {number} image</legend>
      <details className="page-file-chooser" open={page.assetId?undefined:true}><summary>{page.assetId?'Replace page image':'Upload page image'}</summary><div className="studio-fields">
        <div className="form-field studio-wide"><label htmlFor={`${id}-file`}>Page {number} file</label><input id={`${id}-file`} type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>setFile(event.target.files?.[0]??null)}/></div>
        <div className="form-field"><label htmlFor={`${id}-origin`}>Page {number} origin</label><select id={`${id}-origin`} value={origin} onChange={event=>setOrigin(event.target.value)}><option value="human">Created by a person</option><option value="licensed">Licensed page</option><option value="ai">AI-generated page</option></select></div>
        <div className="form-field"><label htmlFor={`${id}-licence`}>Page {number} licence</label><input id={`${id}-licence`} value={licence} maxLength={200} onChange={event=>setLicence(event.target.value)} placeholder="For example, original work"/></div>
        <div className="form-field studio-wide"><label htmlFor={`${id}-rights`}>Page {number} source and rights</label><input id={`${id}-rights`} value={rights} maxLength={1000} onChange={event=>setRights(event.target.value)} placeholder="Creator, source and permission to use this page"/></div>
      </div><Button type="button" variant="secondary" onClick={upload}><Upload size={16} aria-hidden="true"/>{busy?'Uploading…':`Upload page ${number}`}</Button>
      {assets.length>0&&<div className="form-field existing-page-picker"><label htmlFor={`${id}-existing`}>Page {number} from uploaded files</label><select id={`${id}-existing`} value={page.assetId} onChange={event=>onChange({...page,assetId:event.target.value})}><option value="">Choose a complete page image</option>{assets.map(asset=><option key={asset.id} value={asset.id}>{asset.filename}</option>)}</select></div>}
      </details>
      <div className="form-field page-description"><label htmlFor={`${id}-alt`}>Page {number} description</label><textarea id={`${id}-alt`} value={page.alt} maxLength={300} rows={2} onChange={event=>onChange({...page,alt:event.target.value})}/><p className="field-help">Describe the page for someone who cannot see it. This description is not printed on the image.</p></div>
    </fieldset>
  </section>;
}
