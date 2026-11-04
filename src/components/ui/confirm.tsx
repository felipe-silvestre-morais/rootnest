'use client';
import {useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {X} from 'lucide-react';

// Rootnest's own "Are you sure?" dialog. Never use window.confirm, alert or prompt: they look like the browser, not Rootnest.
// `await confirmAction({...})` resolves true only when the person chooses the confirm button.
export type ConfirmOptions={title:string;message?:string;confirmLabel:string;cancelLabel?:string;danger?:boolean};
export function confirmAction(options:ConfirmOptions):Promise<boolean>{
  return new Promise(resolve=>{
    const host=document.createElement('div'),root=createRoot(host),opener=document.activeElement as HTMLElement|null;
    document.body.append(host);
    const finish=(answer:boolean)=>{root.unmount();host.remove();opener?.focus?.();resolve(answer);};
    root.render(<ConfirmDialog {...options} onAnswer={finish}/>);
  });
}
function ConfirmDialog({title,message,confirmLabel,cancelLabel='Cancel',danger,onAnswer}:ConfirmOptions&{onAnswer:(answer:boolean)=>void}){
  const ref=useRef<HTMLDialogElement>(null),done=useRef(false);
  const answer=(value:boolean)=>{if(done.current)return;done.current=true;ref.current?.close();onAnswer(value);};
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();},[]);
  // Escape, the close button and a click outside all mean "no".
  return <dialog ref={ref} className="plan-dialog confirm-dialog" aria-labelledby="confirm-title" aria-describedby={message?'confirm-message':undefined} onClose={()=>answer(false)} onClick={event=>{if(event.target===ref.current)answer(false);}}>
    <div className="plan-dialog-body"><div className="plan-dialog-heading"><h2 id="confirm-title">{title}</h2><button type="button" className="plan-dialog-close" aria-label="Close" onClick={()=>answer(false)}><X size={20}/></button></div>
      {message&&<p id="confirm-message" className="confirm-message">{message}</p>}
      <div className="button-row confirm-actions"><button type="button" className="button button-secondary" onClick={()=>answer(false)}>{cancelLabel}</button><button type="button" autoFocus className={`button button-primary${danger?' button-danger':''}`} onClick={()=>answer(true)}>{confirmLabel}</button></div>
    </div></dialog>;
}
