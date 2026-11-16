/* eslint-disable @next/next/no-img-element -- Authenticated rendered sheets are served without the public image optimiser. */
'use client';
import {useEffect,useRef,useState} from 'react';
import {Download,FileText,Image as ImageIcon,Printer} from 'lucide-react';
import type {LessonDocument} from '@/features/authoring/document';
type Warning={page:number;kind:string;severity:'notice'|'warning';message:string};
export function LessonPreview({document,revisionId,dirty}:{document:LessonDocument;revisionId?:string;dirty:boolean}){
  const chosen=document.pages.map(page=>page.assetId),count=document.pages.length,ready=chosen.every(Boolean);
  return <aside className="studio-preview" aria-label="Lesson page preview"><div className="preview-heading"><h2>Your print preview</h2><p>Each page on an A4 sheet, with the Entrello footer that appears on every preview, page image and PDF.</p></div>
    {document.pages.map((page,index)=><article className="preview-sheet image-page-preview" key={`${index}-${page.assetId}`} aria-label={`Page ${index+1} preview`}><p className="preview-page-number">Page {index+1} · A4</p>{page.assetId?<SheetImage key={`${page.assetId}-${count}`} src={`/api/admin/render/${page.assetId}?page=${index+1}&count=${count}`} alt={`${page.alt||`Page ${index+1}`}, on an A4 sheet with the Entrello footer`}/>:<div className="preview-placeholder">Upload a complete image for page {index+1}.</div>}</article>)}
    {ready&&<PrintChecks assets={chosen}/>}
    <section className="print-downloads" aria-labelledby="print-downloads-title"><h3 id="print-downloads-title"><Printer size={18} aria-hidden="true"/>Print and download</h3>
      {revisionId&&!dirty&&ready?<><p>Downloads use the saved revision and include the Entrello watermark.</p><div className="download-list">
        <a className="button button-primary" href={`/api/lessons/${revisionId}/download?format=pdf`} download><Download size={17} aria-hidden="true"/>Download PDF</a>
        <a className="button button-secondary" href={`/api/lessons/${revisionId}/download?format=guide`} download><FileText size={17} aria-hidden="true"/>Parent guide PDF</a>
        {document.pages.map((_,index)=><a key={index} className="button button-secondary" href={`/api/lessons/${revisionId}/download?format=page&page=${index+1}`} download><ImageIcon size={17} aria-hidden="true"/>Page {index+1} image</a>)}
      </div></>:<p className="field-help">{ready?'Save your draft to download the latest version.':'Add every page image and save your draft to download it.'}</p>}
    </section>
  </aside>;
}
export function SheetImage({src,alt}:{src:string;alt:string}){
  const [attempt,setAttempt]=useState(0),[failed,setFailed]=useState(false),[loaded,setLoaded]=useState(false),image=useRef<HTMLImageElement>(null);
  // A server-rendered image can finish loading before hydration attaches onLoad/onError.
  useEffect(()=>{const element=image.current;if(element?.complete){if(element.naturalWidth>0)setLoaded(true);else setFailed(true);}},[attempt]);
  if(failed)return <div className="image-recovery"><p>Preview unavailable.</p><button type="button" className="text-link" onClick={()=>{setFailed(false);setLoaded(false);setAttempt(attempt+1);}}>Retry preview</button></div>;
  return <>{!loaded&&<p className="field-help">Preparing A4 preview…</p>}<img ref={image} className="sheet-image" src={attempt?`${src}&retry=${attempt}`:src} alt={alt} hidden={!loaded} onLoad={()=>setLoaded(true)} onError={()=>setFailed(true)}/></>;
}
function PrintChecks({assets}:{assets:string[]}){
  const key=assets.join(','),[result,setResult]=useState<{key:string;warnings?:Warning[];error?:string}>({key:''});
  useEffect(()=>{let active=true;
    fetch(`/api/admin/print-check?assets=${key}`).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.message);if(active)setResult({key,warnings:data.warnings});})
      .catch(error=>{if(active)setResult({key,error:error instanceof Error?error.message:'Print checks are unavailable.'});});
    return()=>{active=false;};
  },[key]);
  const current=result.key===key?result:{key};
  return <section className="print-checks" aria-labelledby="print-checks-title" aria-live="polite"><h3 id="print-checks-title">Print check</h3>
    {current.error?<p className="field-help">{current.error}</p>:!current.warnings?<p className="field-help">Checking resolution, fit and contrast…</p>:current.warnings.length===0?<p className="print-ok">Ready to print: sharp, well-fitted and readable in black and white.</p>:
    <ul>{current.warnings.map((warning,index)=><li key={index} className={`print-${warning.severity}`}><strong>{warning.severity==='warning'?'Check':'Note'}:</strong> {warning.message}</li>)}</ul>}
  </section>;
}
