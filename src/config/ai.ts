// USD per 1M tokens. Defaults from OpenAI's pricing page on 6 November 2026; override with
// AI_PRICING_JSON when prices or models change. Vision input is billed as text input.
// gpt-5-mini and gpt-5-nano shut down on 11 December 2026; their prices stay so older traces still cost.
export type Price={textIn:number;cachedIn:number;textOut:number;imageIn:number;imageOut:number};
const imageTwo:Price={textIn:5,cachedIn:1.25,textOut:0,imageIn:8,imageOut:30};
export const DEFAULT_PRICES:Record<string,Price>={
  'gpt-6.1-sol':{textIn:2,cachedIn:0.1,textOut:10,imageIn:2,imageOut:0},
  'gpt-6.1-terra':{textIn:1,cachedIn:0.05,textOut:5,imageIn:1,imageOut:0},
  'gpt-6-luna':{textIn:0.1,cachedIn:0.01,textOut:0.5,imageIn:0.1,imageOut:0},
  'gpt-5.6-terra':{textIn:2,cachedIn:0.2,textOut:12,imageIn:2,imageOut:0},
  'gpt-5-mini':{textIn:0.25,cachedIn:0.025,textOut:2,imageIn:0.25,imageOut:0},
  'gpt-5-nano':{textIn:0.05,cachedIn:0.005,textOut:0.4,imageIn:0.05,imageOut:0},
  'gpt-image-2.6-sunburst':imageTwo,'gpt-image-2.6-flare':imageTwo,
  'gpt-image-2':imageTwo,'gpt-image-2.5-flare':imageTwo,'gpt-image-2.5-sunburst':imageTwo,
  'gpt-image-1-mini':{textIn:2,cachedIn:0.2,textOut:0,imageIn:2.5,imageOut:8},
  'omni-moderation-latest':{textIn:0,cachedIn:0,textOut:0,imageIn:0,imageOut:0}
};
// Output tokens assumed for a portrait/landscape page when the provider does not report usage.
export const IMAGE_OUTPUT_ESTIMATE={low:420,medium:1600,high:6300} as const;
export type ImageQuality=keyof typeof IMAGE_OUTPUT_ESTIMATE;

export type AiConfig={
  enabled:boolean;provider:'openai'|'fake';apiKey:string;baseUrl:string;
  models:{text:string;image:string;moderation:string};
  imageQuality:ImageQuality;reasoningEffort:'minimal'|'low'|'medium'|'high';
  monthlyBudgetUsd:number;requestMaxUsd:number;timeoutMs:number;
  prices:Record<string,Price>;problem:string|null;
};
function amount(value:string|undefined,fallback:number,max:number){const n=value===undefined||value===''?fallback:Number(value);return Number.isFinite(n)&&n>=0&&n<=max?n:NaN;}
export function readAiConfig(env:Record<string,string|undefined>=process.env):AiConfig{
  const development=(env.APP_ENV??env.NODE_ENV??'development')==='development'||env.NODE_ENV==='test';
  const provider=env.AI_PROVIDER==='fake'?'fake':'openai';
  const quality=(env.AI_IMAGE_QUALITY??'medium') as ImageQuality;
  const effort=(env.AI_REASONING_EFFORT??'low') as AiConfig['reasoningEffort'];
  let prices={...DEFAULT_PRICES},problem:string|null=null;
  if(env.AI_PRICING_JSON){try{prices={...prices,...JSON.parse(env.AI_PRICING_JSON)};}catch{problem='AI_PRICING_JSON is not valid JSON.';}}
  const config:AiConfig={
    enabled:env.AI_PILOT_ENABLED==='true',provider,apiKey:env.OPENAI_API_KEY??'',baseUrl:(env.OPENAI_BASE_URL??'https://api.openai.com/v1').replace(/\/$/,''),
    models:{text:env.AI_TEXT_MODEL||'gpt-6.1-terra',image:env.AI_IMAGE_MODEL||'gpt-image-2.6-sunburst',moderation:env.AI_MODERATION_MODEL||'omni-moderation-latest'},
    imageQuality:quality,reasoningEffort:effort,
    monthlyBudgetUsd:amount(env.AI_PILOT_MONTHLY_BUDGET_USD,25,10000),requestMaxUsd:amount(env.AI_REQUEST_MAX_USD,1.5,100),
    timeoutMs:amount(env.AI_TIMEOUT_MS,240000,600000),prices,problem
  };
  // Report configuration problems instead of throwing, so admin pages can explain them.
  if(!problem&&provider==='fake'&&!development) problem='The fake AI provider is limited to development and tests.';
  if(!problem&&provider==='openai'&&!config.apiKey) problem='Set OPENAI_API_KEY to run the AI pilot.';
  if(!problem&&!new URL(config.baseUrl).protocol.startsWith('https')&&!development) problem='OPENAI_BASE_URL must use HTTPS.';
  if(!problem&&!(quality in IMAGE_OUTPUT_ESTIMATE)) problem='AI_IMAGE_QUALITY must be low, medium or high.';
  if(!problem&&!['minimal','low','medium','high'].includes(effort)) problem='AI_REASONING_EFFORT must be minimal, low, medium or high.';
  if(!problem&&[config.monthlyBudgetUsd,config.requestMaxUsd,config.timeoutMs].some(Number.isNaN)) problem='Check the AI budget and timeout settings.';
  if(!problem){const missing=Object.values(config.models).find(model=>!prices[model]);if(missing) problem=`Add a price for ${missing} in AI_PRICING_JSON so its cost can be traced.`;}
  config.problem=problem;
  return config;
}
