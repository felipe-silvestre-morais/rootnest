'use client';
import {useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {X} from 'lucide-react';

// Rootnest's own "Are you sure?" dialog. Never use window.confirm, alert or prompt: they look like the browser, not Rootnest.
// `await confirmAction({...})` resolves true only when the person chooses the confirm button.
export type ConfirmOptions={title:string;message?:string;confirmLabel:string;cancelLabel?:string;danger?:boolean};
export function confirmAction({confirmLabel,danger,...options}:ConfirmOptions):Promise<boolean>{
  return chooseAction({...options,choices:[{value:'yes',label:confirmLabel,danger}]}).then(answer=>answer==='yes');
}
// The same dialog with more than one way forward, such as "Delete the path only" or "Delete it and its lessons".
// Resolves with the chosen value, or null when the person cancels. The last choice is the main button.
export type Choice<T extends string>={value:T;label:string;danger?:boolean};
export type ChooseOptions<T extends string>={title:string;message?:string;detailsTitle?:string;details?:string[];choices:Choice<T>[];cancelLabel?:string};
export function chooseAction<T extends string>(options:ChooseOptions<T>):Promise<T|null>{
  return new Promise(resolve=>{
    const host=document.createElement('div'),root=createRoot(host),opener=document.activeElement as HTMLElement|null;
    document.body.append(host);
    const finish=(answer:T|null)=>{root.unmount();host.remove();opener?.focus?.();resolve(answer);};
    root.render(<ConfirmDialog {...options} onAnswer={finish}/>);
  });
}
function ConfirmDialog<T extends string>({title,message,detailsTitle,details,choices,cancelLabel='Cancel',onAnswer}:ChooseOptions<T>&{onAnswer:(answer:T|null)=>void}){
  const ref=useRef<HTMLDialogElement>(null),done=useRef(false);
  const answer=(value:T|null)=>{if(done.current)return;done.current=true;ref.current?.close();onAnswer(value);};
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();},[]);
  const described=message||details?.length;
  // Escape, the close button and a click outside all mean "no".
  return <dialog ref={ref} className="plan-dialog confirm-dialog" aria-labelledby="confirm-title" aria-describedby={described?'confirm-message':undefined} onClose={()=>answer(null)} onClick={event=>{if(event.target===ref.current)answer(null);}}>
    <div className="plan-dialog-body"><div className="plan-dialog-heading"><h2 id="confirm-title">{title}</h2><button type="button" className="plan-dialog-close" aria-label="Close" onClick={()=>answer(null)}><X size={20}/></button></div>
      {described&&<div id="confirm-message">{message&&<p className="confirm-message">{message}</p>}{details?.length?<>{detailsTitle&&<p className="confirm-message confirm-details-title">{detailsTitle}</p>}<ul className="confirm-details">{details.map(line=><li key={line}>{line}</li>)}</ul></>:null}</div>}
      <div className="button-row confirm-actions"><button type="button" className="button button-secondary" onClick={()=>answer(null)}>{cancelLabel}</button>
        {choices.map((choice,index)=><button key={choice.value} type="button" autoFocus={index===choices.length-1} className={`button ${index===choices.length-1?`button-primary${choice.danger?' button-danger':''}`:`button-secondary${choice.danger?' button-danger-outline':''}`}`} onClick={()=>answer(choice.value)}>{choice.label}</button>)}</div>
    </div></dialog>;
}
