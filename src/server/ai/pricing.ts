import {IMAGE_OUTPUT_ESTIMATE,type ImageQuality,type Price} from '@/config/ai';

export type Usage={textIn:number;cachedIn:number;imageIn:number;textOut:number;imageOut:number;reasoning:number};
export const noUsage=():Usage=>({textIn:0,cachedIn:0,imageIn:0,textOut:0,imageOut:0,reasoning:0});

// Cached tokens are a subset of text input and billed at the cached rate.
export function costUsd(price:Price,usage:Usage){
  const fresh=Math.max(0,usage.textIn-usage.cachedIn);
  return round((fresh*price.textIn+usage.cachedIn*price.cachedIn+usage.textOut*price.textOut+usage.imageIn*price.imageIn+usage.imageOut*price.imageOut)/1_000_000);
}
export const round=(value:number)=>Math.round(value*1_000_000)/1_000_000;
// About four characters per token; reservations deliberately round up.
export const tokensFor=(text:string)=>Math.ceil(text.length/3.5)+50;

// Worst-case reservations taken before each call.
export function estimateText(price:Price,prompt:string,maxOutputTokens:number,imageTokens=0){
  return costUsd(price,{...noUsage(),textIn:tokensFor(prompt)+imageTokens,textOut:maxOutputTokens});
}
export function estimateImage(price:Price,prompt:string,quality:ImageQuality){
  return costUsd(price,{...noUsage(),textIn:tokensFor(prompt),imageOut:Math.ceil(IMAGE_OUTPUT_ESTIMATE[quality]*1.25)});
}
// An edit also reads the current page as image input.
export const EDIT_INPUT_ESTIMATE=1600;
export function estimateEdit(price:Price,prompt:string,quality:ImageQuality){
  return round(estimateImage(price,prompt,quality)+costUsd(price,{...noUsage(),imageIn:Math.ceil(EDIT_INPUT_ESTIMATE*1.25)}));
}
// Used when an image call succeeds without reporting usage.
export function assumedImageUsage(prompt:string,quality:ImageQuality):Usage{return {...noUsage(),textIn:tokensFor(prompt),imageOut:IMAGE_OUTPUT_ESTIMATE[quality]};}
