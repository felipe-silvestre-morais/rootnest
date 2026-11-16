/* eslint-disable @next/next/no-img-element -- Blog pictures are served by authorised routes. */
'use client';
import Link from 'next/link';
import {useEffect,useMemo,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {ArrowDown,ArrowUp,Bold,BookOpen,CornerDownLeft,Eye,Heading2,Heading3,ImagePlus,Italic,Link2,List,ListOrdered,Loader2,Minus,PenLine,Plus,Quote,Route,Search,Send,Sparkles,Trash2,Undo2,Wand2,X} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import {Button} from '../ui/button';
import {confirmAction} from '../ui/confirm';
import {AssetImage} from '../studio/asset-image';
import {BlogBody} from './blog-body';
import {CategoryPill} from './blog-card';
import {blogCategories,blogImageSrc,blogImages,blogLimits,blogPath,readyToPublish,type BlogCategory,type BlogDocument,type BlogItem} from '@/features/blog/document';
import {bodyCards,readingMinutes} from '@/features/blog/format';
import type {AdminBlogItem} from '@/server/blog/service';
import styles from './blog-admin.module.css';

type Initial={id:string|null;authorName:string|null;status:'draft'|'published';publishedAt:string|null;editVersion:number;savedImages:string[];document:BlogDocument;labels:AdminBlogItem[]};
export type BlogAiState={available:boolean;note:string};
const tools:{label:ToolLabel;icon:LucideIcon;keys?:string}[]=[{label:'Heading',icon:Heading2},{label:'Smaller heading',icon:Heading3},{label:'Bold',icon:Bold,keys:'Ctrl+B'},{label:'Italic',icon:Italic,keys:'Ctrl+I'},
  {label:'Link',icon:Link2,keys:'Ctrl+K'},{label:'Bulleted list',icon:List},{label:'Numbered list',icon:ListOrdered},{label:'Quote',icon:Quote},{label:'Divider',icon:Minus}];
type ToolLabel='Heading'|'Smaller heading'|'Bold'|'Italic'|'Link'|'Bulleted list'|'Numbered list'|'Quote'|'Divider';
const marker=(item:BlogItem)=>`[[${item.kind}:${item.id}]]`;
const keyOf=(item:BlogItem)=>`${item.kind}:${item.id}`;
const origins={human:'Made or photographed by Entrello',ai:'Made with an AI tool',licensed:'Used with permission or a free licence'} as const;
type Origin=keyof typeof origins;

// The blog editor: words on the left with a formatting bar, a live preview on the right.
export function BlogEditor({initial,ai,notice:startNotice=''}:{initial:Initial;ai:BlogAiState;notice?:string}){
  const router=useRouter(),body=useRef<HTMLTextAreaElement>(null),coverInput=useRef<HTMLInputElement>(null),pictureInput=useRef<HTMLInputElement>(null);
  const [doc,setDoc]=useState(initial.document),[saved,setSaved]=useState(JSON.stringify(initial.document)),[version,setVersion]=useState(initial.editVersion);
  const [status,setStatus]=useState(initial.status),[savedImages,setSavedImages]=useState(new Set(initial.savedImages));
  const [labels,setLabels]=useState(new Map(initial.labels.map(label=>[keyOf(label),label])));
  const [busy,setBusy]=useState<''|'save'|'publish'|'delete'|'cover'|'picture'|'ai'>(''),[error,setError]=useState(''),[notice,setNotice]=useState(startNotice);
  const [origin,setOrigin]=useState<Origin>('human'),[view,setView]=useState<'write'|'preview'>('write');
  const dirty=JSON.stringify(doc)!==saved,id=initial.id;
  const update=(changes:Partial<BlogDocument>)=>{setDoc(current=>({...current,...changes}));setNotice('');};

  // The browser's own "Leave site?" warning is the only one allowed when closing a tab with unsaved changes.
  useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};addEventListener('beforeunload',warn);return()=>removeEventListener('beforeunload',warn);},[dirty]);

  async function call(url:string,init:RequestInit){const response=await fetch(url,init),data=response.status===204?null:await response.json();if(!response.ok)throw new Error(data?.message||'That did not work. Please try again.');return data;}
  // Returns the post id once saved. A new post opens its own editor page, unless publishing goes on to do that.
  async function save(openSaved=true):Promise<string|null>{
    setBusy('save');setError('');setNotice('');
    try{
      if(!id){const created=await call('/api/admin/blog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(doc)});setSaved(JSON.stringify(doc));if(openSaved)router.replace(`/admin/blog/${created.id}?saved=1`);return created.id as string;}
      const result=await call(`/api/admin/blog/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({document:doc,editVersion:version})});
      setVersion(result.editVersion);setSaved(JSON.stringify(doc));setSavedImages(new Set(blogImages(doc)));setNotice(status==='published'?'Saved. Families see the changes now.':'Draft saved. Only staff can see it.');return id;
    }catch(problem){setError(problem instanceof Error?problem.message:'The post did not save.');return null;}
    finally{setBusy('');}
  }
  async function publish(on:boolean){
    if(on){const problem=readyToPublish(doc);if(problem){setError(problem);return;}}
    if(!(await confirmAction(on?{title:'Publish this post?',message:'Everyone can read it on the blog straight away.',confirmLabel:'Publish'}:{title:'Take this post off the blog?',message:'It goes back to being a draft. Families can no longer open it.',confirmLabel:'Unpublish',danger:true})))return;
    const postId=dirty||!id?await save(false):id;
    if(!postId)return;
    setBusy('publish');setError('');
    try{const result=await call(`/api/admin/blog/${postId}/publish`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({publish:on})});
      if(!id){router.replace(`/admin/blog/${postId}?published=1`);return;}
      setStatus(result.status);setVersion(result.editVersion);setNotice(on?'Published. It is on the blog now.':'Unpublished. It is a draft again.');}
    // A new post is saved by now: open its editor rather than leave a second copy to be made.
    catch(problem){if(!id){router.replace(`/admin/blog/${postId}?saved=1`);return;}setError(problem instanceof Error?problem.message:'That did not work.');}finally{setBusy('');}
  }
  async function remove(){
    if(!id||!(await confirmAction({title:'Delete this post?',message:status==='published'?'It disappears from the blog at once and cannot be brought back.':'The draft is deleted and cannot be brought back.',confirmLabel:'Delete post',danger:true})))return;
    setBusy('delete');setError('');
    try{await call(`/api/admin/blog/${id}`,{method:'DELETE'});setSaved(JSON.stringify(doc));router.push('/admin/blog');}
    catch(problem){setError(problem instanceof Error?problem.message:'The post was not deleted.');setBusy('');}
  }
  async function upload(file:File){
    if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Choose a PNG, JPEG or WebP picture.');
    if(file.size>8*1024*1024)throw new Error('Choose a picture up to 8 MB.');
    return (await call('/api/admin/blog/images',{method:'POST',headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(file.name),'X-Image-Origin':origin},body:file})).id as string;
  }
  async function chooseCover(file:File){setBusy('cover');setError('');try{update({coverAssetId:await upload(file)});}catch(problem){setError(problem instanceof Error?problem.message:'The picture did not upload.');}finally{setBusy('');if(coverInput.current)coverInput.current.value='';}}
  async function addPicture(file:File){setBusy('picture');setError('');
    try{const asset=await upload(file);insert(`\n\n![Describe the picture](image:${asset})\n\n`,{select:'Describe the picture'});}
    catch(problem){setError(problem instanceof Error?problem.message:'The picture did not upload.');}finally{setBusy('');if(pictureInput.current)pictureInput.current.value='';}}

  // Formatting buttons change the text the way typing would, then put the cursor back where it makes sense.
  function edit(change:(text:string,start:number,end:number)=>{text:string;start:number;end:number}){
    const area=body.current;if(!area)return;
    const next=change(doc.body,area.selectionStart,area.selectionEnd);
    update({body:next.text});
    requestAnimationFrame(()=>{area.focus();area.setSelectionRange(next.start,next.end);});
  }
  function wrap(mark:string,placeholder:string){edit((text,start,end)=>{const chosen=text.slice(start,end)||placeholder;return {text:text.slice(0,start)+mark+chosen+mark+text.slice(end),start:start+mark.length,end:start+mark.length+chosen.length};});}
  function linePrefix(prefix:string|((index:number)=>string)){edit((text,start,end)=>{
    const from=text.lastIndexOf('\n',start-1)+1,toBreak=text.indexOf('\n',end),to=toBreak<0?text.length:toBreak;
    const lines=text.slice(from,to).split('\n').map((line,index)=>`${typeof prefix==='string'?prefix:prefix(index)}${line.replace(/^(#{2,3}\s|>\s?|[-*]\s|\d+[.)]\s)/,'')}`);
    const joined=lines.join('\n');return {text:text.slice(0,from)+joined+text.slice(to),start:from,end:from+joined.length};
  });}
  function insert(snippet:string,{select}:{select?:string}={}){edit((text,start,end)=>{const next=text.slice(0,start)+snippet+text.slice(end),at=select?start+snippet.indexOf(select):start+snippet.length;return {text:next,start:at,end:select?at+select.length:at};});}
  function link(){edit((text,start,end)=>{const words=text.slice(start,end)||'link text',snippet=`[${words}](https://)`;return {text:text.slice(0,start)+snippet+text.slice(end),start:start+words.length+3,end:start+words.length+11};});}
  function runTool(label:ToolLabel){
    switch(label){
      case 'Heading':return linePrefix('## ');case 'Smaller heading':return linePrefix('### ');
      case 'Bold':return wrap('**','bold words');case 'Italic':return wrap('*','italic words');case 'Link':return link();
      case 'Bulleted list':return linePrefix('- ');case 'Numbered list':return linePrefix(index=>`${index+1}. `);
      case 'Quote':return linePrefix('> ');case 'Divider':return insert('\n\n---\n\n');
    }
  }
  function shortcuts(event:React.KeyboardEvent){if(!(event.ctrlKey||event.metaKey))return;const key=event.key.toLowerCase();if(key==='b'){event.preventDefault();wrap('**','bold words');}else if(key==='i'){event.preventDefault();wrap('*','italic words');}else if(key==='k'){event.preventDefault();link();}}

  // Attached lessons and paths.
  const [query,setQuery]=useState(''),[options,setOptions]=useState<AdminBlogItem[]>([]),[searching,setSearching]=useState(false);
  useEffect(()=>{let active=true;const timer=setTimeout(async()=>{setSearching(true);try{const response=await fetch(`/api/admin/blog/attachments?q=${encodeURIComponent(query)}`,{cache:'no-store'});if(response.ok&&active)setOptions(await response.json());}catch{}finally{if(active)setSearching(false);}},query?300:0);return()=>{active=false;clearTimeout(timer);};},[query]);
  const attached=new Set(doc.items.map(keyOf));
  function attach(option:AdminBlogItem){if(attached.has(keyOf(option))||doc.items.length>=blogLimits.items)return;setLabels(new Map(labels).set(keyOf(option),option));update({items:[...doc.items,{kind:option.kind,id:option.id}]});}
  function move(index:number,by:number){const items=[...doc.items],[item]=items.splice(index,1);items.splice(index+by,0,item);update({items});}
  // A card can also sit inside the text, on a line of its own where the cursor is. Removing the item removes that line too.
  const placed=useMemo(()=>new Set(bodyCards(doc.body).map(keyOf)),[doc.body]);
  function place(item:BlogItem){
    if(placed.has(keyOf(item))){const at=doc.body.indexOf(marker(item));const area=body.current;if(area&&at>=0){area.focus();area.setSelectionRange(at,at+marker(item).length);}return;}
    insert(`\n\n${marker(item)}\n\n`);
  }
  function detach(index:number){
    const item=doc.items[index],text=doc.body.split('\n').filter(line=>line.trim().toLowerCase()!==marker(item)).join('\n').replace(/\n{3,}/g,'\n\n');
    update({items:doc.items.filter((_,i)=>i!==index),body:text});
  }

  // The AI writer drafts the title, summary and text from a request. Nothing is saved until the author saves.
  const [aiPrompt,setAiPrompt]=useState('');
  async function writeWithAi(){
    if(aiPrompt.trim().length<10){setError('Tell the AI a little more about the post: what it is about and anything it must say.');return;}
    if((doc.title.trim()||doc.summary.trim()||doc.body.trim())&&!(await confirmAction({title:'Replace what you have written?',message:'The AI writes a new title, summary and text. Your cover and attached lessons and paths stay; pictures in the text are removed.',confirmLabel:'Write a new draft'})))return;
    setBusy('ai');setError('');setNotice('');
    try{
      const draft=await call('/api/admin/blog/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:aiPrompt,category:doc.category,items:doc.items})});
      update({title:draft.title,summary:draft.summary,category:draft.category,body:draft.body});
      setNotice('The AI wrote a draft. Read it carefully, check every fact and change anything you need. It is not saved yet.');
    }catch(problem){setError(problem instanceof Error?problem.message:'The AI could not write the post.');}
    finally{setBusy('');}
  }
  const cardPreview=(kind:'lesson'|'path',itemId:string)=>{const label=labels.get(`${kind}:${itemId}`),Icon=kind==='lesson'?BookOpen:Route;
    return <div className={styles.previewCard}><span className={styles.itemIcon} data-kind={kind} aria-hidden="true"><Icon size={16}/></span><span><strong>{label?.title??(kind==='lesson'?'A lesson':'A path')}</strong><small>{label?.detail??'Shows as a card here'}</small></span></div>;};

  const picture=(assetId:string,alt:string)=>id&&savedImages.has(assetId)?<img src={blogImageSrc(id,assetId)} alt={alt}/>:<AssetImage id={assetId} alt={alt} fullSize/>;
  const minutes=useMemo(()=>readingMinutes(doc.body),[doc.body]);
  const working=busy!=='';

  return <div className={styles.editor}>
    <div className={styles.bar}>
      <div className={styles.barStart}><Link className="text-link" href="/admin/blog">← All posts</Link><span className={styles.status} data-status={status}>{status==='published'?'Published':'Draft'}</span>{dirty&&<span className={styles.unsaved}>Unsaved changes</span>}</div>
      <div className={styles.barActions}>
        {id&&<Link className="text-link" href={blogPath(doc.title||'post',id)} target="_blank">{status==='published'?'View on the blog':'Preview on the blog'}</Link>}
        <Button type="button" variant="secondary" disabled={working||(!dirty&&!!id)} onClick={()=>void save()}>{busy==='save'?<Loader2 size={16} className="spin" aria-hidden="true"/>:null}{status==='published'?'Save changes':'Save draft'}</Button>
        {status==='published'?<Button type="button" variant="secondary" disabled={working} onClick={()=>void publish(false)}><Undo2 size={16} aria-hidden="true"/>Unpublish</Button>
          :<Button type="button" disabled={working} onClick={()=>void publish(true)}><Send size={16} aria-hidden="true"/>Publish</Button>}
      </div>
    </div>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <p role="status" className={notice?'form-notice':'sr-only'}>{notice}</p>
    <div className={styles.switch} role="group" aria-label="Show"><button type="button" aria-pressed={view==='write'} onClick={()=>setView('write')}><PenLine size={16} aria-hidden="true"/>Write</button><button type="button" aria-pressed={view==='preview'} onClick={()=>setView('preview')}><Eye size={16} aria-hidden="true"/>Preview</button></div>

    <div className={styles.layout} data-view={view}>
      <div className={styles.write}>
        <section className={`${styles.panel} ${styles.aiPanel}`} aria-labelledby="post-ai">
          <div className={styles.panelHead}><h2 id="post-ai"><Sparkles size={18} aria-hidden="true"/>Write with AI</h2><span className={styles.optional}>Optional</span></div>
          {ai.available?<>
            <p className="field-help">Say what the post is about, who it is for and anything it must mention. Add lessons or paths below first, and the AI places their cards in the text.</p>
            <div className={styles.field}><label htmlFor="post-ai-prompt" className="sr-only">What should the post say?</label>
              <textarea id="post-ai-prompt" rows={3} maxLength={2000} value={aiPrompt} disabled={busy==='ai'} onChange={event=>setAiPrompt(event.target.value)}
                placeholder="For example: tell parents about our three new autumn lessons on leaves, and suggest a short nature walk to go with them."/>
              <span className={styles.count}>{aiPrompt.length}/2000</span></div>
            <div className={styles.aiActions}><p className="field-help">AI can get things wrong, so check every fact before you publish.</p>
              <Button type="button" disabled={working} onClick={()=>void writeWithAi()}>{busy==='ai'?<Loader2 size={16} className="spin" aria-hidden="true"/>:<Wand2 size={16} aria-hidden="true"/>}{busy==='ai'?'Writing… this can take a minute':'Write the post'}</Button></div>
          </>:<p className="field-help">{ai.note}</p>}
        </section>

        <section className={styles.panel} aria-labelledby="post-basics">
          <h2 id="post-basics" className="sr-only">The post</h2>
          <label className={styles.titleField}><span className="sr-only">Title</span><textarea rows={1} value={doc.title} maxLength={blogLimits.title} placeholder="Give your post a title" onKeyDown={event=>{if(event.key==='Enter')event.preventDefault();}} onChange={event=>update({title:event.target.value.replace(/\s*\n\s*/g,' ')})}/></label>
          <div className={styles.field}><label htmlFor="post-summary">Summary</label><textarea id="post-summary" rows={2} maxLength={blogLimits.summary} value={doc.summary} placeholder="One or two sentences families see on the blog page and when the post is shared." onChange={event=>update({summary:event.target.value})}/>
            <span className={styles.count}>{doc.summary.length}/{blogLimits.summary}</span></div>
          <fieldset className={styles.kinds}><legend>What kind of post is it?</legend>
            {(Object.keys(blogCategories) as BlogCategory[]).map(key=><label key={key}><input type="radio" name="post-category" checked={doc.category===key} onChange={()=>update({category:key})}/><CategoryPill category={key}/></label>)}</fieldset>
        </section>

        <section className={styles.panel} aria-labelledby="post-cover"><div className={styles.panelHead}><h2 id="post-cover">Cover picture</h2><span className={styles.optional}>Optional</span></div>
          <div className={styles.coverBox}>{doc.coverAssetId?picture(doc.coverAssetId,'The post’s cover picture'):<p>No cover yet. The blog shows a drawing in the colours of the post’s kind instead.</p>}
            {busy==='cover'&&<span className={styles.working}><Loader2 size={16} className="spin" aria-hidden="true"/>Uploading…</span>}</div>
          <input ref={coverInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event=>{const file=event.target.files?.[0];if(file)void chooseCover(file);}}/>
          <div className={styles.coverActions}><Button type="button" variant="secondary" disabled={working} onClick={()=>coverInput.current?.click()}><ImagePlus size={16} aria-hidden="true"/>{doc.coverAssetId?'Change picture':'Upload a picture'}</Button>
            {doc.coverAssetId&&<Button type="button" variant="secondary" disabled={working} onClick={()=>update({coverAssetId:null})}><X size={16} aria-hidden="true"/>Remove</Button>}
            <label className={styles.origin}><span>Pictures you upload are</span><select value={origin} onChange={event=>setOrigin(event.target.value as Origin)}>{Object.entries(origins).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
          <p className="field-help">A wide picture works best (3 by 2). PNG, JPEG or WebP, up to 8 MB. Only use pictures Entrello may publish.</p>
        </section>

        <section className={styles.panel} aria-labelledby="post-body"><div className={styles.panelHead}><h2 id="post-body">Write</h2><span className={styles.optional}>{minutes} min read</span></div>
          <div className={styles.toolbar} role="toolbar" aria-label="Formatting">
            {tools.map(tool=><button key={tool.label} type="button" title={tool.keys?`${tool.label} (${tool.keys})`:tool.label} aria-label={tool.label} onClick={()=>runTool(tool.label)}><tool.icon size={18} aria-hidden="true"/></button>)}
            <span className={styles.toolGap}/>
            <button type="button" className={styles.toolWide} disabled={working} onClick={()=>pictureInput.current?.click()}>{busy==='picture'?<Loader2 size={16} className="spin" aria-hidden="true"/>:<ImagePlus size={16} aria-hidden="true"/>}Picture</button>
            <input ref={pictureInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event=>{const file=event.target.files?.[0];if(file)void addPicture(file);}}/>
          </div>
          <label htmlFor="post-body-text" className="sr-only">Post text</label>
          <textarea id="post-body-text" ref={body} className={styles.bodyText} value={doc.body} maxLength={blogLimits.body} onKeyDown={shortcuts} onChange={event=>update({body:event.target.value})}
            placeholder={'Start writing…\n\nSelect words and use the buttons above to make them bold, a heading or a link. Leave an empty line between paragraphs.'}/>
          <details className={styles.help}><summary>Formatting help</summary><dl>
            <div><dt>## Heading</dt><dd>A section heading (### for a smaller one)</dd></div><div><dt>**bold** and *italic*</dt><dd>Emphasis</dd></div>
            <div><dt>[words](https://…)</dt><dd>A link. Use /explore for Entrello pages</dd></div><div><dt>- item / 1. item</dt><dd>Bulleted or numbered lists, one item per line</dd></div>
            <div><dt>&gt; words</dt><dd>A highlighted quote</dd></div><div><dt>---</dt><dd>A divider</dd></div>
            <div><dt>![What it shows](image:…)</dt><dd>A picture. Use the Picture button; add a caption in quotes after the id</dd></div>
            <div><dt>[[lesson:…]]</dt><dd>A lesson or path card inside the text. Use “Place in text” under Lessons and paths</dd></div></dl></details>
        </section>

        <section className={styles.panel} aria-labelledby="post-cards"><div className={styles.panelHead}><h2 id="post-cards">Lessons and paths</h2><span className={styles.optional}>{doc.items.length}/{blogLimits.items}</span></div>
          <p className="field-help">They show as cards under the post, so families can open them straight away. Use “Place in text” to show one inside the text instead, where your cursor is. Only public lessons and paths can be added.</p>
          {doc.items.length>0&&<ol className={styles.attachedList}>{doc.items.map((item,index)=>{const label=labels.get(keyOf(item));const Icon=item.kind==='lesson'?BookOpen:Route;return <li key={keyOf(item)} data-missing={label&&!label.available?'true':undefined}>
            <span className={styles.itemIcon} data-kind={item.kind} aria-hidden="true"><Icon size={18}/></span><span className={styles.itemText}><strong>{label?.title??(item.kind==='lesson'?'Lesson':'Path')}</strong><small>{label?.detail}</small>{placed.has(keyOf(item))&&<span className={styles.inText}>In the text</span>}</span>
            <span className={styles.itemActions}><button type="button" className={styles.placeButton} onClick={()=>place(item)} aria-label={`${placed.has(keyOf(item))?'Find':'Place'} ${label?.title??'item'} in the text`}><CornerDownLeft size={15} aria-hidden="true"/><span>{placed.has(keyOf(item))?'Find in text':'Place in text'}</span></button><button type="button" aria-label={`Move ${label?.title??'item'} up`} disabled={index===0} onClick={()=>move(index,-1)}><ArrowUp size={16} aria-hidden="true"/></button><button type="button" aria-label={`Move ${label?.title??'item'} down`} disabled={index===doc.items.length-1} onClick={()=>move(index,1)}><ArrowDown size={16} aria-hidden="true"/></button>
              <button type="button" aria-label={`Remove ${label?.title??'item'}`} onClick={()=>detach(index)}><Trash2 size={16} aria-hidden="true"/></button></span></li>;})}</ol>}
          <div className={styles.search}><Search size={18} aria-hidden="true"/><label htmlFor="post-card-search" className="sr-only">Find a lesson or path</label><input id="post-card-search" type="search" value={query} placeholder="Find a lesson or path by name" onChange={event=>setQuery(event.target.value)}/>{searching&&<Loader2 size={16} className="spin" aria-hidden="true"/>}</div>
          <ul className={styles.options} aria-label="Lessons and paths to add">{options.map(option=>{const added=attached.has(keyOf(option)),Icon=option.kind==='lesson'?BookOpen:Route;return <li key={keyOf(option)}>
            <span className={styles.itemIcon} data-kind={option.kind} aria-hidden="true"><Icon size={18}/></span><span className={styles.itemText}><strong>{option.title}</strong><small>{option.detail}</small></span>
            <Button type="button" variant="secondary" disabled={added||doc.items.length>=blogLimits.items} onClick={()=>attach(option)}>{added?'Added':<><Plus size={15} aria-hidden="true"/>Add</>}</Button></li>;})}
            {!searching&&!options.length&&<li className={styles.noOptions}>Nothing public matches “{query}”.</li>}</ul>
        </section>

        {id&&<section className={`${styles.panel} ${styles.danger}`} aria-labelledby="post-delete"><h2 id="post-delete">Delete this post</h2><p className="field-help">It cannot be brought back. To hide a published post for now, unpublish it instead.</p>
          <Button type="button" variant="secondary" disabled={working} onClick={()=>void remove()}><Trash2 size={16} aria-hidden="true"/>Delete post</Button></section>}
      </div>

      <aside className={styles.preview} aria-label="Preview">
        <p className={styles.previewLabel}><Eye size={15} aria-hidden="true"/>How families will see it</p>
        <div className={styles.previewPage}>
          <div className={styles.previewHead}><CategoryPill category={doc.category}/><h2>{doc.title||'Your title'}</h2>{doc.summary&&<p>{doc.summary}</p>}<span>{initial.authorName?`By ${initial.authorName} · `:''}The Entrello team · {minutes} min read</span></div>
          {doc.coverAssetId&&<div className={styles.previewCover}>{picture(doc.coverAssetId,'')}</div>}
          {doc.body.trim()?<div className={styles.previewBody}><BlogBody body={doc.body} picture={picture} card={cardPreview}/></div>:<p className={styles.previewEmpty}>Your words appear here as you write.</p>}
          {doc.items.some(item=>!placed.has(keyOf(item)))&&<div className={styles.previewCards}><strong>Cards under the post</strong><ul>{doc.items.filter(item=>!placed.has(keyOf(item))).map(item=><li key={keyOf(item)}>{item.kind==='lesson'?<BookOpen size={14} aria-hidden="true"/>:<Route size={14} aria-hidden="true"/>}{labels.get(keyOf(item))?.title??item.kind}</li>)}</ul></div>}
        </div>
      </aside>
    </div>
  </div>;
}
