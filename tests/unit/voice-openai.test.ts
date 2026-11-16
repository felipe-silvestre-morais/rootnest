import {describe,expect,it} from 'vitest';
import {readVoiceConfig} from '@/config/voice';
import {createOpenAiVoiceProvider,type SocketLike} from '@/server/voice/provider';
import {pcmToMp3} from '@/server/voice/mp3';

type Event=Record<string,unknown>;
const config={...readVoiceConfig({APP_ENV:'production',OPENAI_API_KEY:'sk-test'}),timeoutMs:5000};
const pcm=(seconds:number)=>Buffer.alloc(24000*2*seconds).toString('base64');
const done={type:'response.done',response:{status:'completed',usage:{input_token_details:{text_tokens:120},output_token_details:{audio_tokens:300}}}};

// A stand-in for the Realtime WebSocket: records what is sent and replays scripted server events once a response is asked for.
function fakeSocket(reply:(Event|'close')[]){
  const sent:Event[]=[];let opened:{url:string;init:unknown}|null=null;
  class Socket implements SocketLike{
    onopen:(()=>void)|null=null;onmessage:((event:{data:unknown})=>void)|null=null;onerror:((event:unknown)=>void)|null=null;onclose:((event:{code:number;reason:string})=>void)|null=null;
    constructor(url:string,init:unknown){opened={url,init};setTimeout(()=>this.onopen?.(),0);}
    send(data:string){const event=JSON.parse(data);sent.push(event);
      if(event.type==='response.create') setTimeout(()=>{for(const item of reply){if(item==='close'){this.onclose?.({code:1006,reason:''});return;}this.onmessage?.({data:JSON.stringify(item)});}},0);}
    close(){}
  }
  return {Socket,sent,opened:()=>opened};
}

describe('OpenAI read-aloud voice',()=>{
  it('asks cedar to read the text word for word and returns an MP3 with the transcript and usage',async()=>{
    const socket=fakeSocket([{type:'response.output_audio.delta',delta:pcm(1)},{type:'response.output_audio.delta',delta:pcm(1)},{type:'response.output_audio_transcript.done',transcript:'Hello there!'},done]);
    const speech=await createOpenAiVoiceProvider(config,socket.Socket).speak('Hello there!','Be playful.');
    expect(socket.opened()?.url).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini');
    expect(JSON.stringify(socket.opened()?.init)).toContain('Bearer sk-test');
    const [session,response]=socket.sent;
    expect(session).toMatchObject({type:'session.update',session:{type:'realtime',output_modalities:['audio'],audio:{output:{voice:'cedar'}}}});
    expect(response.type).toBe('response.create');expect(JSON.stringify(response)).toContain('Say exactly the following');expect(JSON.stringify(response)).toContain('Hello there!');expect(JSON.stringify(response)).toContain('Be playful.');
    expect(speech.contentType).toBe('audio/mpeg');expect(speech.bytes[0]).toBe(0xff);expect(speech.bytes.length).toBeGreaterThan(1000);
    expect(speech.transcript).toBe('Hello there!');expect(speech.usage).toEqual({textIn:120,audioOut:300});
  });
  it('fails clearly on an error event, an early close, a failed response or no audio',async()=>{
    const speak=(reply:(Event|'close')[])=>createOpenAiVoiceProvider(config,fakeSocket(reply).Socket).speak('Hi','Be playful.');
    await expect(speak([{type:'error',error:{code:'invalid_api_key',message:'Incorrect API key'}}])).rejects.toThrow(/OPENAI_API_KEY/);
    await expect(speak([{type:'error',error:{code:'server_error',message:'Something broke'}}])).rejects.toThrow(/Something broke/);
    await expect(speak([{type:'response.output_audio.delta',delta:pcm(1)},'close'])).rejects.toThrow(/closed/);
    await expect(speak([{type:'response.done',response:{status:'failed',status_details:{error:{message:'Rate limit'}}}}])).rejects.toThrow(/Rate limit/);
    await expect(speak([done])).rejects.toThrow(/no audio/);
  });
  it('times out instead of waiting forever',async()=>{
    await expect(createOpenAiVoiceProvider({...config,timeoutMs:50},fakeSocket([]).Socket).speak('Hi','x')).rejects.toThrow(/too long/);
  });
  it('encodes 24 kHz speech as MP3',()=>{
    const mp3=pcmToMp3(Buffer.alloc(48000));
    expect(mp3.length).toBeGreaterThan(100);expect(mp3[0]).toBe(0xff);
  });
});
