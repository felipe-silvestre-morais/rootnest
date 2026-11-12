// Read-aloud audio. ElevenLabs bills text to speech per character; $0.08 per 1,000 characters for Eleven v3 on its
// pricing page on 4 November 2026. Override with VOICE_USD_PER_1K_CHARS when the price or model changes.
export type VoiceConfig={provider:'elevenlabs'|'fake';apiKey:string;baseUrl:string;voiceId:string;model:string;usdPer1kChars:number;timeoutMs:number;problem:string|null};
export function readVoiceConfig(env:Record<string,string|undefined>=process.env):VoiceConfig{
  const development=(env.APP_ENV??env.NODE_ENV??'development')==='development'||env.NODE_ENV==='test';
  const provider=env.VOICE_PROVIDER==='fake'||!env.VOICE_PROVIDER&&development&&!env.ELEVENLABS_API_KEY?'fake':'elevenlabs';
  const price=env.VOICE_USD_PER_1K_CHARS?Number(env.VOICE_USD_PER_1K_CHARS):0.08,timeout=env.VOICE_TIMEOUT_MS?Number(env.VOICE_TIMEOUT_MS):120000;
  const config:VoiceConfig={provider,apiKey:env.ELEVENLABS_API_KEY??'',baseUrl:(env.ELEVENLABS_BASE_URL??'https://api.elevenlabs.io').replace(/\/$/,''),
    voiceId:env.ELEVENLABS_VOICE_ID??'',model:env.ELEVENLABS_MODEL||'eleven_v3',usdPer1kChars:price,timeoutMs:timeout,problem:null};
  // Report configuration problems instead of throwing, so the studio can explain them.
  if(provider==='fake'&&!development) config.problem='The fake voice provider is limited to development and tests.';
  else if(provider==='elevenlabs'&&!development&&!config.baseUrl.startsWith('https://')) config.problem='ELEVENLABS_BASE_URL must use HTTPS.';
  else if(provider==='elevenlabs'&&!config.apiKey) config.problem='Set ELEVENLABS_API_KEY to make read-aloud audio.';
  else if(provider==='elevenlabs'&&!/^[A-Za-z0-9]{10,40}$/.test(config.voiceId)) config.problem='Set ELEVENLABS_VOICE_ID to the voice that reads lessons aloud.';
  else if(!Number.isFinite(price)||price<0||price>10||!Number.isFinite(timeout)||timeout<5000||timeout>600000) config.problem='Check VOICE_USD_PER_1K_CHARS and VOICE_TIMEOUT_MS.';
  return config;
}
