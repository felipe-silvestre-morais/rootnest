import {describe,expect,it} from 'vitest';
import {readVoiceConfig} from '@/config/voice';
import {createFakeVoiceProvider} from '@/server/voice/provider';
import {readAloudCost} from '@/server/voice/service';
import {DETAILS_SCHEMA,UPLOAD_SCHEMA,detailsSystem,uploadSystem} from '@/server/ai/prompts';
import {validateLesson,emptyLesson} from '@/features/authoring/document';

describe('read-aloud voice',()=>{
  it('uses the fake voice in development until an ElevenLabs key is set, and explains missing settings',()=>{
    expect(readVoiceConfig({APP_ENV:'development'})).toMatchObject({provider:'fake',problem:null});
    expect(readVoiceConfig({APP_ENV:'production'}).problem).toMatch(/ELEVENLABS_API_KEY/);
    expect(readVoiceConfig({APP_ENV:'production',ELEVENLABS_API_KEY:'key'}).problem).toMatch(/ELEVENLABS_VOICE_ID/);
    expect(readVoiceConfig({APP_ENV:'production',ELEVENLABS_API_KEY:'key',ELEVENLABS_VOICE_ID:'AbCdEf0123456789'})).toMatchObject({provider:'elevenlabs',model:'eleven_v3',problem:null});
    expect(readVoiceConfig({APP_ENV:'production',VOICE_PROVIDER:'fake'}).problem).toMatch(/development/);
  });
  it('makes a playable WAV offline and prices ElevenLabs audio per character',async()=>{
    const speech=await createFakeVoiceProvider().speak('[warmly] Hello!');
    expect(speech.contentType).toBe('audio/wav');expect(speech.bytes.subarray(0,4).toString()).toBe('RIFF');expect(speech.bytes.subarray(8,12).toString()).toBe('WAVE');
    const live=readVoiceConfig({APP_ENV:'production',ELEVENLABS_API_KEY:'key',ELEVENLABS_VOICE_ID:'AbCdEf0123456789'});
    expect(readAloudCost('x'.repeat(2500),live)).toBe(0.2);expect(readAloudCost('x'.repeat(2500),readVoiceConfig({APP_ENV:'development'}))).toBe(0);
  });
  it('asks both AI flows for a script with audio tags, and keeps it on the lesson',()=>{
    for(const system of [detailsSystem(),uploadSystem()]){expect(system).toContain('read-aloud script');expect(system).toContain('[whispers]');expect(system).toMatch(/never two in a row/i);}
    expect(DETAILS_SCHEMA.required).toContain('narration');expect(UPLOAD_SCHEMA.required).toContain('narration');
    const lesson={...emptyLesson('3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e'),title:'Circles',pages:[{assetId:'4a3c9d2f-5e6b-4c7d-9e8f-0a1b2c3d4e5f',alt:''}]};
    expect(validateLesson({...lesson,narration:' [warmly] Hello! '}).narration).toBe('[warmly] Hello!');
    expect(validateLesson(lesson).narration).toBeUndefined();
    expect(()=>validateLesson({...lesson,narration:'x'.repeat(5001)})).toThrow(/Read-aloud script/);
  });
});
