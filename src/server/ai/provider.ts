import type {ImageQuality} from '@/config/ai';
import type {Usage} from './pricing';

export type Trace={requestId:string|null;usage:Usage;usageReported:boolean;latencyMs:number};
export type ModerationResult=Trace&{flagged:boolean;categories:string[]};
export type StructuredResult<T>=Trace&{output:T|null;refusal:string|null};
export type ImageResult=Trace&{bytes:Buffer;contentType:string};
export type StructuredCall={model:string;system:string;user:string;schemaName:string;schema:object;images?:Buffer[];maxOutputTokens:number;reasoningEffort:string};
export type ImageCall={model:string;prompt:string;size:'1024x1536'|'1536x1024';quality:ImageQuality};
// An edit starts from an existing page image and changes only what the prompt asks.
export type EditCall=ImageCall&{image:Buffer};

// Every provider is interchangeable behind this boundary; the pipeline records what it reports.
export interface AiProvider{
  name:'openai'|'fake';
  moderate(model:string,input:{text?:string;image?:Buffer}):Promise<ModerationResult>;
  structured<T>(call:StructuredCall):Promise<StructuredResult<T>>;
  image(call:ImageCall):Promise<ImageResult>;
  editImage(call:EditCall):Promise<ImageResult>;
}
// retryable: safe to try again. uncertain: the request may have reached the provider and been billed.
export class ProviderError extends Error{
  name='ProviderError';
  constructor(message:string,public retryable:boolean,public uncertain:boolean,public requestId:string|null=null,public status=0){super(message);}
}
