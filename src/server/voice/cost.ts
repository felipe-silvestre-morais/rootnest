import type {VoiceConfig} from '@/config/voice';
import {round,tokensFor} from '../ai/pricing';
import {spokenText} from './spoken';

// About 150 words a minute aloud, and OpenAI bills about 20 audio tokens per second of speech (measured on
// 16 November 2026: 195 tokens for 10 seconds). The estimate adds a
// quarter, because it is checked against the budget before the call; the real cost comes from the reported usage.
const AUDIO_TOKENS_PER_WORD=20*60/150;
export const readAloudCost=(usage:{textIn:number;audioOut:number},config:VoiceConfig)=>config.provider==='fake'?0:round((usage.textIn*config.prices.textIn+usage.audioOut*config.prices.audioOut)/1_000_000);
export function readAloudEstimate(script:string,config:VoiceConfig){
  const spoken=spokenText(script),count=spoken.split(' ').filter(Boolean).length;
  return readAloudCost({textIn:tokensFor(`${config.style}\n${spoken}`)*2,audioOut:Math.ceil(count*AUDIO_TOKENS_PER_WORD*1.25)},config);
}
