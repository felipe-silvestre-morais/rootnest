import type {AiConfig,ImageQuality,Price} from './ai';
import {estimateImage,estimateText} from '@/server/ai/pricing';

// The models an admin can choose on the AI pilot page. Each needs a price in DEFAULT_PRICES (or AI_PRICING_JSON).
// endsOn is the provider's shutdown date: after it the model can no longer be chosen.
export type ModelOption={id:string;note:string;tag?:string;endsOn?:string};
export const TEXT_MODELS:ModelOption[]=[
  {id:'gpt-6.1-terra',tag:'Recommended',note:'Balanced quality and cost. Plans paths and writes lesson details well.'},
  {id:'gpt-6-luna',note:'The cheapest. Fine for short lesson details; weaker at planning long paths.'},
  {id:'gpt-6.1-sol',note:'Stronger reasoning, for long or tricky path plans.'},
  {id:'gpt-5-mini',tag:'Previous default',endsOn:'2026-12-11',note:'What Rootnest used before. OpenAI shuts it down on 11 December 2026.'}
];
export const IMAGE_MODELS:ModelOption[]=[
  {id:'gpt-image-2.6-sunburst',tag:'Recommended',note:'The newest. Best for detailed pages and precise redraws.'},
  {id:'gpt-image-2.6-flare',note:'The newest, tuned for speed. Good for quick tries; fine detail can suffer.'},
  {id:'gpt-image-2.5-sunburst',note:'The generation before 2.6. Strong at edits.'},
  {id:'gpt-image-2',tag:'Previous default',note:'What Rootnest used before.'}
];
export const IMAGE_QUALITIES:{id:ImageQuality;note:string}[]=[
  {id:'low',note:'Rough drafts for trying out a prompt. Small text is often blurry or misspelled.'},
  {id:'medium',note:'Clean pages; normal-size text reads well. A good everyday choice.'},
  {id:'high',note:'Sharpest lines and small text, for pages you mean to keep and print. Slowest.'}
];
export type ModelChoice={text:string|null;image:string|null;quality:ImageQuality|null};

export const ended=(option:ModelOption|undefined,today=new Date())=>!!option?.endsOn&&today.toISOString().slice(0,10)>=option.endsOn;
// The options shown, with the deployment's own default added when it is not in the list.
export function optionsFor(kind:'text'|'image',config:AiConfig):ModelOption[]{
  const list=kind==='text'?TEXT_MODELS:IMAGE_MODELS,fallback=config.models[kind];
  return list.some(option=>option.id===fallback)?list:[...list,{id:fallback,tag:'Deployment default',note:`Set in AI_${kind.toUpperCase()}_MODEL.`}];
}
// The saved choice over the deployment defaults. A choice that has lost its price falls back to the default.
export function applyChoice(config:AiConfig,choice:ModelChoice):AiConfig{
  const pick=(id:string|null,fallback:string)=>id&&config.prices[id]?id:fallback;
  return {...config,models:{...config.models,text:pick(choice.text,config.models.text),image:pick(choice.image,config.models.image)},imageQuality:choice.quality??config.imageQuality};
}

// Worst-case cost of one typical call, for comparing models: lesson details for text, a portrait page for images.
export const textCallCost=(price:Price)=>estimateText(price,'x'.repeat(6000),8000,3600);
export const pageCost=(price:Price,quality:ImageQuality)=>estimateImage(price,'x'.repeat(2500),quality);
// "About 4× cheaper", "About the same", "About 2× more" against the cost of the recommended option.
export function compareCost(cost:number,baseline:number){
  if(!baseline||!cost) return 'Price not known';
  const ratio=cost/baseline;
  if(ratio>0.8&&ratio<1.25) return 'About the same cost';
  const times=ratio<1?1/ratio:ratio;
  if(times<1.75) return ratio<1?'A little cheaper':'A little more';
  return ratio<1?`About ${Math.round(times)}× cheaper`:`About ${Math.round(times)}× more`;
}
