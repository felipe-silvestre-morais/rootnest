import type {VoiceConfig} from '@/config/voice';

export type Speech={bytes:Buffer;contentType:'audio/mpeg'|'audio/wav';requestId:string|null};
export type VoiceProvider={name:string;speak(text:string):Promise<Speech>};
export class VoiceError extends Error {name='VoiceError';constructor(message:string,public status=502){super(message);}}

// ElevenLabs text to speech. Eleven v3 reads audio tags such as [excited] or [whispers] as delivery cues.
export function createElevenLabsProvider(config:VoiceConfig):VoiceProvider{
  return {name:'elevenlabs',async speak(text){
    const response=await fetch(`${config.baseUrl}/v1/text-to-speech/${encodeURIComponent(config.voiceId)}?output_format=mp3_44100_128`,{method:'POST',
      headers:{'xi-api-key':config.apiKey,'Content-Type':'application/json',Accept:'audio/mpeg'},
      body:JSON.stringify({text,model_id:config.model}),signal:AbortSignal.timeout(config.timeoutMs)}).catch(()=>{throw new VoiceError('ElevenLabs could not be reached. Please try again.');});
    if(!response.ok){
      const detail=await response.text().catch(()=>'');
      throw new VoiceError(response.status===401?'ElevenLabs refused the API key. Check ELEVENLABS_API_KEY.':response.status===429?'ElevenLabs is busy or the quota is used up. Please try again later.':`ElevenLabs could not make the audio (${response.status}).${detail?` ${detail.slice(0,300)}`:''}`);
    }
    return {bytes:Buffer.from(await response.arrayBuffer()),contentType:'audio/mpeg',requestId:response.headers.get('request-id')};
  }};
}

// Offline provider for development and tests: a short, quiet two-note chime as a WAV file.
export function createFakeVoiceProvider():VoiceProvider{
  return {name:'fake',async speak(text){
    if(text.includes('fake:error')) throw new VoiceError('The fake voice provider failed on purpose.');
    const rate=16000,seconds=1.5,samples=Math.round(rate*seconds),bytes=Buffer.alloc(44+samples*2);
    bytes.write('RIFF',0);bytes.writeUInt32LE(36+samples*2,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
    bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(samples*2,40);
    for(let i=0;i<samples;i++){const t=i/rate,tone=t<seconds/2?523.25:659.25,fade=Math.min(1,(seconds-t)*4,t*20);bytes.writeInt16LE(Math.round(Math.sin(2*Math.PI*tone*t)*4000*fade),44+i*2);}
    return {bytes,contentType:'audio/wav',requestId:`fake-${Math.random().toString(36).slice(2,10)}`};
  }};
}
export function createVoiceProvider(config:VoiceConfig){return config.provider==='fake'?createFakeVoiceProvider():createElevenLabsProvider(config);}
