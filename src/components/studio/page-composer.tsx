'use client';
import {useRef,useState} from 'react';
import {FileImage,ArrowUpDown,Download,Plus,Upload} from 'lucide-react';
import type {LessonPage} from '@/features/authoring/document';
import {aiToolName,aiTools,freeLicences,OTHER_AI_TOOL,pageRights,pageSources,type AiToolChoice,type FreeLicence,type PageSource} from '@/features/authoring/page-source';
import {Button} from '../ui/button';
import {PageViewer} from '@/components/catalogue/page-viewer';
import {AssetImage,assetUrl} from './asset-image';
export type StudioAsset={id:string;filename:string;width:number;height:number;origin:string;rights:string;licence:string};
// aiDescribes: the AI writes the page descriptions from the images, so the description fields are left out.
// pageTools: extra controls under each page image, such as the AI redraw in Lesson Studio.
export function PageComposer({pages,assets,onChange,onAssets,onNotice,onError,disabled,legacyCount=0,onWorking,aiDescribes=false,pageTools,originals=false}:{originals?:boolean;pageTools?:(index:number,page:LessonPage)=>React.ReactNode;pages:LessonPage[];assets:StudioAsset[];onChange:(pages:LessonPage[])=>void;onAssets:(assets:StudioAsset[])=>void;onNotice:(message:string)=>void;onError:(message:string)=>void;disabled:boolean;legacyCount?:number;onWorking:(working:boolean)=>void;aiDescribes?:boolean}){
  const [undo,setUndo]=useState<LessonPage|null>(null);
  return <section className="studio-section page-composer"><h2>Your lesson pages</h2><p className="studio-help">Each page is one complete image, with its text, activities and design already included. Drag a page here or choose a file.</p>
    {legacyCount>0&&<p className="form-notice">This lesson has pages from the earlier editor. Upload complete page images to replace them. The earlier content is preserved in your account export.</p>}
    <div className="page-slot-list">{pages.map((page,index)=><PageSlot key={`${index}-${page.assetId}`} index={index} page={page} aiDescribes={aiDescribes} originals={originals} tools={pageTools?.(index,page)} assets={assets} disabled={disabled} onWorking={onWorking} onNotice={onNotice} onError={onError} onChange={next=>onChange(pages.map((item,i)=>i===index?next:item))} onUploaded={asset=>onAssets([asset,...assets])}/>)}</div>
    <div className="page-compose-actions">{pages.length===1?<Button type="button" variant="secondary" disabled={disabled} onClick={()=>{setUndo(null);onChange([...pages,{assetId:'',alt:''}]);}}><Plus size={17} aria-hidden="true"/>Add a second page</Button>:<><Button type="button" variant="secondary" disabled={disabled} onClick={()=>{setUndo(null);onChange([pages[1],pages[0]]);}}><ArrowUpDown size={17} aria-hidden="true"/>Swap page order</Button><button type="button" disabled={disabled} className="text-link" onClick={()=>{setUndo(pages[1]);onChange([pages[0]]);}}>Remove second page</button></>}{undo&&pages.length===1&&<button type="button" disabled={disabled} className="text-link" onClick={()=>{onChange([pages[0],undo]);setUndo(null);}}>Undo page removal</button>}</div>
  </section>;
}
// The page as stored, with no footer: a short-lived link, saved under a readable name.
async function downloadOriginal(assetId:string,number:number,filename:string|undefined,onError:(message:string)=>void){
  try{const response=await fetch(await assetUrl(assetId));if(!response.ok)throw new Error();
    const link=document.createElement('a'),href=URL.createObjectURL(await response.blob());
    link.href=href;link.download=`${(filename??`page-${number}`).replace(/\.[a-z0-9]+$/i,'')}-original.webp`;link.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
  }catch{onError(`Page ${number}: the original image could not be downloaded. Please try again.`);}
}
function PageSlot({index,page,assets,onChange,onUploaded,onNotice,onError,disabled,onWorking,aiDescribes,tools,originals}:{originals:boolean;tools?:React.ReactNode;aiDescribes:boolean;index:number;page:LessonPage;assets:StudioAsset[];onChange:(page:LessonPage)=>void;onUploaded:(asset:StudioAsset)=>void;onNotice:(message:string)=>void;onError:(message:string)=>void;disabled:boolean;onWorking:(working:boolean)=>void}){
  const [file,setFile]=useState<File|null>(null),[source,setSource]=useState<PageSource|''>(''),[detail,setDetail]=useState(''),[free,setFree]=useState<FreeLicence>('Public domain'),[aiTool,setAiTool]=useState<AiToolChoice>('ChatGPT'),[otherTool,setOtherTool]=useState(''),[busy,setBusy]=useState(false),[over,setOver]=useState(false),input=useRef<HTMLInputElement>(null);
  function drop(event:React.DragEvent){event.preventDefault();setOver(false);if(disabled||busy)return;const dropped=event.dataTransfer.files[0];if(!dropped)return;
    if(!['image/png','image/jpeg','image/webp'].includes(dropped.type)){onError(`Page ${index+1}: choose a PNG, JPEG or WebP image.`);return;}
    if(input.current)input.current.files=event.dataTransfer.files;setFile(dropped);onError('');}
  const number=index+1,id=`page-${number}`,selected=assets.find(asset=>asset.id===page.assetId);
  async function upload(){
    if(!file){onError(`Page ${number}: choose a PNG, JPEG or WebP image.`);return;}
    if(file.size>8*1024*1024){onError(`Page ${number}: choose an image up to 8 MB.`);return;}
    if(!source){onError(`Page ${number}: say where this page came from.`);return;}
    const answer=source==='ai'?aiToolName(aiTool,otherTool):detail;
    if(source!=='own'&&!answer.trim()){onError(`Page ${number}: ${source==='ai'?'type the name of the AI tool.':pageSources[source].detail}`);return;}
    const {origin,rights,licence}=pageRights(source,answer,free);
    setBusy(true);onWorking(true);onError('');
    try{const response=await fetch('/api/media',{method:'POST',headers:{'Content-Type':file.type,'x-asset-metadata':encodeURIComponent(JSON.stringify({name:file.name,origin,rights,licence}))},body:file});const result=await response.json();if(!response.ok)throw new Error(result.message);
      onUploaded({id:result.id,filename:result.name,width:result.width,height:result.height,origin,rights,licence});onChange({...page,assetId:result.id});onNotice(aiDescribes?`Page ${number} uploaded.`:`Page ${number} uploaded. Save your draft to keep it.`);
    }catch(error){onError(error instanceof Error?error.message:'Upload failed. Your previous page is unchanged.');}finally{setBusy(false);onWorking(false);}
  }
  return <section className="page-image-slot" aria-label={`Page ${number}`}><div className="page-slot-heading"><span className="page-number-badge"><FileImage size={20} aria-hidden="true"/></span><div><h3>Page {number}</h3><p>{selected?`${selected.filename} · ${selected.width} × ${selected.height}`:'Add the complete page image'}</p></div></div>
    {page.assetId?<div className="page-file-thumbnail"><AssetImage key={page.assetId} id={page.assetId} alt={page.alt}/><PageViewer key={`view-${page.assetId}`} src={()=>assetUrl(page.assetId)} label={`Page ${number}`}/></div>:<div className={`page-upload-placeholder${over?' is-over':''}`} onDragOver={event=>{event.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)} onDrop={drop}><FileImage size={36} aria-hidden="true"/><p>{file?file.name:'Your whole page goes here.'}</p><span>{file?'Now say where it came from, then upload it.':'Drag and drop an image here · PNG, JPEG or WebP · up to 8 MB'}</span></div>}
    {page.assetId&&originals&&<div className="button-row"><Button type="button" variant="secondary" onClick={()=>void downloadOriginal(page.assetId,number,selected?.filename,onError)}><Download size={16} aria-hidden="true"/>Download original</Button></div>}
    {tools}
    <fieldset disabled={disabled||busy}><legend className="sr-only">Page {number} image</legend>
      <details className="page-file-chooser" open={page.assetId?undefined:true}><summary>{page.assetId?'Replace page image':'Upload page image'}</summary><div className="studio-fields">
        <div className="form-field studio-wide"><label htmlFor={`${id}-file`}>Page {number} file</label><input ref={input} id={`${id}-file`} type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>setFile(event.target.files?.[0]??null)}/></div>
        <fieldset className="form-field studio-wide page-source"><legend>Where did this page come from?</legend><div className="page-source-options">{Object.entries(pageSources).map(([value,option])=><label key={value}><input type="radio" name={`${id}-source`} checked={source===value} onChange={()=>setSource(value as PageSource)}/><span><strong>{option.label}</strong><small>{option.hint}</small></span></label>)}</div></fieldset>
        {source==='free'&&<div className="form-field studio-wide"><label htmlFor={`${id}-licence`}>Which licence?</label><select id={`${id}-licence`} value={free} onChange={event=>setFree(event.target.value as FreeLicence)}>{Object.entries(freeLicences).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>}
        {source==='ai'&&<div className="form-field studio-wide"><label htmlFor={`${id}-ai-tool`}>{pageSources.ai.detail}</label><select id={`${id}-ai-tool`} value={aiTool} onChange={event=>setAiTool(event.target.value as AiToolChoice)}>{aiTools.map(tool=><option key={tool} value={tool}>{tool}</option>)}<option value={OTHER_AI_TOOL}>Another tool…</option></select></div>}
        {source==='ai'&&aiTool===OTHER_AI_TOOL&&<div className="form-field studio-wide"><label htmlFor={`${id}-ai-other`}>Name of the AI tool</label><input id={`${id}-ai-other`} value={otherTool} maxLength={200} onChange={event=>setOtherTool(event.target.value)}/></div>}
        {source&&source!=='own'&&source!=='ai'&&<div className="form-field studio-wide"><label htmlFor={`${id}-detail`}>{pageSources[source].detail}</label><input id={`${id}-detail`} value={detail} maxLength={900} onChange={event=>setDetail(event.target.value)}/></div>}
      </div><Button type="button" variant="secondary" onClick={upload}><Upload size={16} aria-hidden="true"/>{busy?'Uploading…':`Upload page ${number}`}</Button>
      </details>
      {!aiDescribes&&<div className="form-field page-description"><label htmlFor={`${id}-alt`}>Page {number} description</label><textarea id={`${id}-alt`} value={page.alt} maxLength={600} rows={2} onChange={event=>onChange({...page,alt:event.target.value})}/><p className="field-help">Optional. Describe the page for someone who cannot see it. This description is not printed on the image.</p></div>}
    </fieldset>
  </section>;
}
