import {noUsage,type Usage} from './pricing';
import {ProviderError,type AiProvider,type ImageResult,type ModerationResult,type StructuredResult} from './provider';

type Fetch=typeof fetch;
type Json=Record<string,unknown>;
const number=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:0;
function object(value:unknown):Json{return value&&typeof value==='object'?value as Json:{};}

export function createOpenAiProvider(options:{apiKey:string;baseUrl:string;timeoutMs:number;fetch?:Fetch}):AiProvider{
  const send=options.fetch??fetch;
  // A FormData body is sent as multipart, which the image edit endpoint needs for the source image.
  async function post(path:string,body:object|FormData){
    const started=performance.now();let response:Response;
    try{
      const form=body instanceof FormData;
      response=await send(`${options.baseUrl}${path}`,{method:'POST',headers:{Authorization:`Bearer ${options.apiKey}`,...(form?{}:{'Content-Type':'application/json'})},body:form?body:JSON.stringify(body),signal:AbortSignal.timeout(options.timeoutMs)});
    }catch(error){
      // A timeout or dropped connection may still be billed by the provider.
      throw new ProviderError(error instanceof Error&&error.name==='TimeoutError'?'The provider did not answer in time.':'The provider could not be reached.',true,true);
    }
    const requestId=response.headers.get('x-request-id'),latencyMs=Math.round(performance.now()-started);
    let data:Json={};try{data=object(await response.json());}catch{/* Status decides below. */}
    if(!response.ok){
      const message=typeof object(data.error).message==='string'?String(object(data.error).message).slice(0,500):`Provider error ${response.status}.`;
      throw new ProviderError(message,response.status===429||response.status>=500,response.status>=500,requestId,response.status);
    }
    return {data,requestId,latencyMs};
  }
  return {
    name:'openai',
    async moderate(model,input):Promise<ModerationResult>{
      const parts:object[]=[];
      if(input.text) parts.push({type:'text',text:input.text});
      if(input.image) parts.push({type:'image_url',image_url:{url:`data:image/png;base64,${input.image.toString('base64')}`}});
      const {data,requestId,latencyMs}=await post('/moderations',{model,input:parts});
      const results=Array.isArray(data.results)?data.results.map(object):[];
      const categories=[...new Set(results.flatMap(result=>Object.entries(object(result.categories)).filter(([,value])=>value===true).map(([key])=>key)))];
      return {requestId,latencyMs,usage:noUsage(),usageReported:true,flagged:results.some(result=>result.flagged===true),categories};
    },
    async structured<T>(call:Parameters<AiProvider['structured']>[0]):Promise<StructuredResult<T>>{
      const content:object[]=[{type:'input_text',text:call.user}];
      for(const image of call.images??[]) content.push({type:'input_image',image_url:`data:image/png;base64,${image.toString('base64')}`,detail:'high'});
      const {data,requestId,latencyMs}=await post('/responses',{
        model:call.model,instructions:call.system,input:[{role:'user',content}],max_output_tokens:call.maxOutputTokens,store:false,
        reasoning:{effort:call.reasoningEffort},text:{format:{type:'json_schema',name:call.schemaName,schema:call.schema,strict:true}}
      });
      const usage=responseUsage(data.usage);
      const parts=(Array.isArray(data.output)?data.output.map(object):[]).filter(item=>item.type==='message').flatMap(item=>Array.isArray(item.content)?item.content.map(object):[]);
      const refusal=parts.find(part=>part.type==='refusal');
      if(refusal) return {requestId,latencyMs,usage,usageReported:true,output:null,refusal:String(refusal.refusal??'The model refused.').slice(0,1000)};
      if(data.status!=='completed') throw new ProviderError(`The response was ${String(data.status)}: ${String(object(data.incomplete_details).reason??'no reason given')}.`,false,false,requestId);
      const textPart=parts.find(part=>part.type==='output_text');
      try{return {requestId,latencyMs,usage,usageReported:true,output:JSON.parse(String(textPart?.text)) as T,refusal:null};}
      catch{throw new ProviderError('The response was not valid JSON.',false,false,requestId);}
    },
    async image(call):Promise<ImageResult>{
      return imageResult(await post('/images/generations',{model:call.model,prompt:call.prompt,size:call.size,quality:call.quality,n:1,output_format:'png',moderation:'auto'}));
    },
    async editImage(call):Promise<ImageResult>{
      const form=new FormData();
      form.append('model',call.model);form.append('prompt',call.prompt);form.append('size',call.size);form.append('quality',call.quality);form.append('n','1');form.append('output_format','png');
      form.append('image',new Blob([new Uint8Array(call.image)],{type:'image/png'}),'page.png');
      return imageResult(await post('/images/edits',form));
    }
  };
}
function imageResult({data,requestId,latencyMs}:{data:Json;requestId:string|null;latencyMs:number}):ImageResult{
  const first=object(Array.isArray(data.data)?data.data[0]:undefined);
  if(typeof first.b64_json!=='string') throw new ProviderError('The provider returned no image.',false,false,requestId);
  const raw=object(data.usage),details=object(raw.input_tokens_details),reported=typeof raw.output_tokens==='number';
  // Image output is billed as image tokens; input splits into text and image tokens when reported.
  const usage:Usage={...noUsage(),textIn:number(details.text_tokens)||(Object.keys(details).length?0:number(raw.input_tokens)),imageIn:number(details.image_tokens),imageOut:number(raw.output_tokens)};
  return {requestId,latencyMs,usage,usageReported:reported,bytes:Buffer.from(first.b64_json,'base64'),contentType:'image/png'};
}
export function responseUsage(value:unknown):Usage{
  const usage=object(value);
  return {...noUsage(),textIn:number(usage.input_tokens),cachedIn:number(object(usage.input_tokens_details).cached_tokens),textOut:number(usage.output_tokens),reasoning:number(object(usage.output_tokens_details).reasoning_tokens)};
}
