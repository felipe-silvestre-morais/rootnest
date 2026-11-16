import {describe,expect,it} from 'vitest';
import {readVoiceConfig,VOICES} from '@/config/voice';
import {createFakeVoiceProvider} from '@/server/voice/provider';
import {scriptMismatch,spokenText} from '@/server/voice/spoken';
import {readAloudEstimate} from '@/server/voice/cost';
import {applyVoice,setVoiceChoice} from '@/server/voice/service';
import type {Pool} from 'pg';
import {DETAILS_SCHEMA,UPLOAD_SCHEMA,detailsSystem,uploadSystem} from '@/server/ai/prompts';
import {validateLesson,emptyLesson} from '@/features/authoring/document';

describe('read-aloud voice',()=>{
  it('drops ElevenLabs tags before the script is spoken, keeping pauses',()=>{
    expect(spokenText('[warmly] Hello! [pause] Ready? [PAUSE]Go')).toBe('Hello! … Ready? … Go');
    expect(spokenText('Hi [laughs] , there')).toBe('Hi, there');
    expect(spokenText('[excited]')).toBe('');
    expect(spokenText('Wait...  [softly] what is THAT?\n\nA circle!')).toBe('Wait... what is THAT? A circle!');
  });
  it('measures how much of the script the voice left out',()=>{
    expect(scriptMismatch('Hello there friend','hello, there friend!')).toBe(0);
    expect(scriptMismatch('one two three four','one two')).toBe(0.5);
    expect(scriptMismatch('It’s a circle… isn’t it?',"it's a circle isn't it")).toBe(0);
    expect(scriptMismatch('',"anything")).toBe(0);
  });
  it('uses the fake voice in development until an OpenAI key is set, and explains bad settings',()=>{
    expect(readVoiceConfig({APP_ENV:'development'})).toMatchObject({provider:'fake',problem:null});
    expect(readVoiceConfig({APP_ENV:'development',OPENAI_API_KEY:'key'})).toMatchObject({provider:'openai',model:'gpt-realtime-2.1-mini',voice:'cedar',problem:null});
    expect(readVoiceConfig({APP_ENV:'production'}).problem).toMatch(/OPENAI_API_KEY/);
    expect(readVoiceConfig({APP_ENV:'production',OPENAI_API_KEY:'key',VOICE_NAME:'onyx'}).problem).toMatch(/VOICE_NAME/);
    expect(readVoiceConfig({APP_ENV:'production',OPENAI_API_KEY:'key',OPENAI_BASE_URL:'http://proxy.test/v1'}).problem).toMatch(/HTTPS/);
    expect(readVoiceConfig({APP_ENV:'production',VOICE_PROVIDER:'fake'}).problem).toMatch(/development/);
    expect(readVoiceConfig({APP_ENV:'production',OPENAI_API_KEY:'key',VOICE_PRICING_JSON:'{'}).problem).toMatch(/VOICE_PRICING_JSON/);
    expect(readVoiceConfig({APP_ENV:'production',OPENAI_API_KEY:'key',VOICE_STYLE:'Calm and slow.'}).style).toBe('Calm and slow.');
    expect(VOICES).toContain('cedar');expect(VOICES).not.toContain('onyx');
  });
  it('accepts only listed voices on the Models tab, and ignores a saved voice that is no longer offered',async()=>{
    await expect(setVoiceChoice(null as unknown as Pool,'admin','onyx')).rejects.toMatchObject({status:400,message:/listed voices/});
    await expect(setVoiceChoice(null as unknown as Pool,'admin',42)).rejects.toMatchObject({status:400});
    const config=readVoiceConfig({APP_ENV:'development',OPENAI_API_KEY:'key'});
    expect(applyVoice(config,{voice:'marin'}).voice).toBe('marin');expect(applyVoice(config,{voice:'onyx'}).voice).toBe('cedar');expect(applyVoice(config,{voice:null}).voice).toBe('cedar');
  });
  it('makes a playable WAV offline, and estimates OpenAI audio from the spoken words',async()=>{
    const speech=await createFakeVoiceProvider().speak('Hello!','Be cheerful.');
    expect(speech.contentType).toBe('audio/wav');expect(speech.bytes.subarray(0,4).toString()).toBe('RIFF');expect(speech.transcript).toBe('Hello!');
    const live=readVoiceConfig({APP_ENV:'production',OPENAI_API_KEY:'key'});
    // 450 words is three minutes: 3,600 audio tokens, plus a quarter for safety, at $20 per million.
    const estimate=readAloudEstimate(Array(450).fill('word').join(' '),live);
    expect(estimate).toBeGreaterThan(0.09);expect(estimate).toBeLessThan(0.095);
    expect(readAloudEstimate('[warmly] Hello',readVoiceConfig({APP_ENV:'development'}))).toBe(0);
  });
  it('asks both AI flows for a plain spoken script, and keeps it on the lesson',()=>{
    for(const system of [detailsSystem(),uploadSystem()]){expect(system).toContain('read-aloud script');expect(system).toContain('ellipsis');expect(system).not.toContain('[whispers]');expect(system).not.toMatch(/ElevenLabs/);}
    expect(DETAILS_SCHEMA.required).toContain('narration');expect(UPLOAD_SCHEMA.required).toContain('narration');
    const lesson={...emptyLesson('3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e'),title:'Circles',pages:[{assetId:'4a3c9d2f-5e6b-4c7d-9e8f-0a1b2c3d4e5f',alt:''}]};
    expect(validateLesson({...lesson,narration:' Hello! '}).narration).toBe('Hello!');
    expect(validateLesson(lesson).narration).toBeUndefined();
    expect(()=>validateLesson({...lesson,narration:'x'.repeat(5001)})).toThrow(/Read-aloud script/);
  });
});
