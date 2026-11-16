import {Mp3Encoder} from '@breezystack/lamejs';

// Realtime audio arrives as 16-bit mono PCM. MP3 keeps a three-minute lesson near 1.5 MB instead of 8 MB as WAV,
// and needs no ffmpeg on the server.
export function pcmToMp3(pcm:Buffer,rate=24000,kbps=64){
  // Copied so the samples start on an even byte, which Int16Array needs; pooled Buffers may not.
  const samples=new Int16Array(new Uint8Array(pcm.subarray(0,pcm.length-pcm.length%2)).buffer),encoder=new Mp3Encoder(1,rate,kbps),parts:Uint8Array[]=[];
  // Whole MP3 frames at a time, as the encoder expects.
  for(let i=0;i<samples.length;i+=1152*20) parts.push(encoder.encodeBuffer(samples.subarray(i,i+1152*20)));
  parts.push(encoder.flush());
  // The encoder hands back Int8Arrays despite its types.
  return Buffer.concat(parts.filter(part=>part.length).map(part=>Buffer.from(part.buffer,part.byteOffset,part.length)));
}
