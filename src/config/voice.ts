// Read-aloud audio, made by OpenAI's Realtime model gpt-realtime-2.1-mini (the speech models tts-1, tts-1-hd and
// gpt-4o-mini-tts shut down on 6 January 2027). Prices are per million tokens, from OpenAI's model page on
// 16 November 2026: text input $0.60, audio output $20. Override with VOICE_PRICING_JSON when they change.
export const VOICES=['alloy','ash','ballad','coral','echo','sage','shimmer','verse','marin','cedar'] as const;
export type VoicePrices={textIn:number;audioOut:number};
export type VoiceConfig={provider:'openai'|'fake';apiKey:string;baseUrl:string;model:string;voice:string;style:string;prices:VoicePrices;timeoutMs:number;problem:string|null};
export const DEFAULT_VOICE_MODEL='gpt-realtime-2.1-mini',DEFAULT_VOICE='cedar';
export const DEFAULT_VOICE_STYLE='You are a lively, playful primary-school teacher reading to a child aged 5 to 9: a bright, expressive, smiling voice, a lively but clear pace, and real pauses after questions so the child can answer.';
export const isVoice=(value:unknown):value is string=>typeof value==='string'&&(VOICES as readonly string[]).includes(value);

export function readVoiceConfig(env:Record<string,string|undefined>=process.env):VoiceConfig{
  const development=(env.APP_ENV??env.NODE_ENV??'development')==='development'||env.NODE_ENV==='test';
  const provider=env.VOICE_PROVIDER==='fake'||!env.VOICE_PROVIDER&&development&&!env.OPENAI_API_KEY?'fake':'openai';
  const timeout=env.VOICE_TIMEOUT_MS?Number(env.VOICE_TIMEOUT_MS):180000;
  let prices:VoicePrices={textIn:0.6,audioOut:20},problem:string|null=null;
  if(env.VOICE_PRICING_JSON){try{prices={...prices,...JSON.parse(env.VOICE_PRICING_JSON)};}catch{problem='VOICE_PRICING_JSON is not valid JSON.';}}
  const config:VoiceConfig={provider,apiKey:env.OPENAI_API_KEY??'',baseUrl:(env.OPENAI_BASE_URL??'https://api.openai.com/v1').replace(/\/$/,''),
    model:env.VOICE_MODEL||DEFAULT_VOICE_MODEL,voice:env.VOICE_NAME||DEFAULT_VOICE,style:env.VOICE_STYLE?.trim()||DEFAULT_VOICE_STYLE,prices,timeoutMs:timeout,problem};
  // Report configuration problems instead of throwing, so the studio and the AI pilot can explain them.
  if(problem) return config;
  if(provider==='fake'&&!development) config.problem='The fake voice provider is limited to development and tests.';
  else if(provider==='openai'&&!development&&!config.baseUrl.startsWith('https://')) config.problem='OPENAI_BASE_URL must use HTTPS.';
  else if(provider==='openai'&&!config.apiKey) config.problem='Set OPENAI_API_KEY to make read-aloud audio.';
  else if(!isVoice(config.voice)) config.problem=`VOICE_NAME must be one of ${VOICES.join(', ')}.`;
  else if(![prices.textIn,prices.audioOut].every(price=>Number.isFinite(price)&&price>=0&&price<=1000)||!Number.isFinite(timeout)||timeout<5000||timeout>600000) config.problem='Check VOICE_PRICING_JSON and VOICE_TIMEOUT_MS.';
  return config;
}
