import type {VoiceConfig} from '@/config/voice';
import {pcmToMp3} from './mp3';

export type Speech={bytes:Buffer;contentType:'audio/mpeg'|'audio/wav';requestId:string|null;transcript:string;usage:{textIn:number;audioOut:number}};
export type VoiceProvider={name:string;speak(text:string,instructions:string):Promise<Speech>};
export class VoiceError extends Error {name='VoiceError';constructor(message:string,public status=502){super(message);}}

// The parts of the WebSocket API used here, so tests can stand in a scripted socket.
export type SocketLike={onopen:(()=>void)|null;onmessage:((event:{data:unknown})=>void)|null;onerror:((event:unknown)=>void)|null;onclose:((event:{code:number;reason:string})=>void)|null;send(data:string):void;close():void};
type SocketClass=new(url:string,init:{headers:Record<string,string>})=>SocketLike;
type ServerEvent={type:string;delta?:string;transcript?:string;event_id?:string;error?:{code?:string;message?:string};
  response?:{id?:string;status?:string;status_details?:{error?:{message?:string}};usage?:{input_token_details?:{text_tokens?:number};output_token_details?:{audio_tokens?:number}}}};

const keyProblem=(code?:string,message='')=>code==='invalid_api_key'||/api key/i.test(message);
// OpenAI's Realtime model has no "text in, file out" call: open a session, ask for one spoken response, and keep
// the streamed 24 kHz PCM. The transcript lets the service check the voice kept to the script.
export function createOpenAiVoiceProvider(config:VoiceConfig,Socket:SocketClass=WebSocket as unknown as SocketClass):VoiceProvider{
  return {name:'openai',speak(text,instructions){return new Promise<Speech>((resolve,reject)=>{
    const url=`${config.baseUrl.replace(/^http/,'ws')}/realtime?model=${encodeURIComponent(config.model)}`;
    const audio:Buffer[]=[];let transcript='',settled=false,socket:SocketLike;
    const finish=(error:VoiceError|null,speech?:Speech)=>{if(settled)return;settled=true;clearTimeout(timer);try{socket.close();}catch{}if(error)reject(error);else resolve(speech!);};
    const timer=setTimeout(()=>finish(new VoiceError('OpenAI took too long to make the audio. Please try again.')),config.timeoutMs);
    try{socket=new Socket(url,{headers:{Authorization:`Bearer ${config.apiKey}`}});}catch{clearTimeout(timer);reject(new VoiceError('OpenAI could not be reached. Please try again.'));return;}
    socket.onopen=()=>{
      socket.send(JSON.stringify({type:'session.update',session:{type:'realtime',output_modalities:['audio'],instructions,audio:{output:{voice:config.voice,format:{type:'audio/pcm',rate:24000}}}}}));
      socket.send(JSON.stringify({type:'response.create',response:{instructions:`${instructions}\n\nSay exactly the following, word for word, adding nothing before or after it:\n\n${text}`}}));
    };
    socket.onmessage=({data})=>{
      let event:ServerEvent;try{event=JSON.parse(String(data));}catch{return;}
      if(event.type==='response.output_audio.delta'&&event.delta) audio.push(Buffer.from(event.delta,'base64'));
      else if(event.type==='response.output_audio_transcript.done') transcript=event.transcript??transcript;
      else if(event.type==='error'){const {code,message}=event.error??{};finish(new VoiceError(keyProblem(code,message)?'OpenAI refused the API key. Check OPENAI_API_KEY.':`OpenAI could not make the audio. ${message??''}`.trim()));}
      else if(event.type==='response.done'){
        const response=event.response??{};
        if(response.status&&response.status!=='completed') return finish(new VoiceError(`OpenAI stopped making the audio (${response.status}). ${response.status_details?.error?.message??''}`.trim()));
        const pcm=Buffer.concat(audio);
        if(!pcm.length) return finish(new VoiceError('OpenAI returned no audio. Please try again.'));
        finish(null,{bytes:pcmToMp3(pcm),contentType:'audio/mpeg',requestId:response.id??null,transcript,
          usage:{textIn:response.usage?.input_token_details?.text_tokens??0,audioOut:response.usage?.output_token_details?.audio_tokens??0}});
      }
    };
    socket.onerror=()=>finish(new VoiceError('OpenAI could not be reached. Please try again.'));
    socket.onclose=({code,reason})=>finish(new VoiceError(code===1008||keyProblem(undefined,reason)?'OpenAI refused the API key. Check OPENAI_API_KEY.':'The connection to OpenAI closed before the audio was finished. Please try again.'));
  });}};
}

// Offline provider for development and tests: a short, quiet two-note chime as a WAV file.
export function createFakeVoiceProvider():VoiceProvider{
  return {name:'fake',async speak(text){
    if(text.includes('fake:error')) throw new VoiceError('The fake voice provider failed on purpose.');
    const rate=16000,seconds=1.5,samples=Math.round(rate*seconds),bytes=Buffer.alloc(44+samples*2);
    bytes.write('RIFF',0);bytes.writeUInt32LE(36+samples*2,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
    bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(samples*2,40);
    for(let i=0;i<samples;i++){const t=i/rate,tone=t<seconds/2?523.25:659.25,fade=Math.min(1,(seconds-t)*4,t*20);bytes.writeInt16LE(Math.round(Math.sin(2*Math.PI*tone*t)*4000*fade),44+i*2);}
    return {bytes,contentType:'audio/wav',requestId:`fake-${Math.random().toString(36).slice(2,10)}`,transcript:text,usage:{textIn:0,audioOut:0}};
  }};
}
export function createVoiceProvider(config:VoiceConfig){return config.provider==='fake'?createFakeVoiceProvider():createOpenAiVoiceProvider(config);}
