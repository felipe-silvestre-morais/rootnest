// The words the voice says. Scripts written for ElevenLabs carry audio tags such as [warmly]; OpenAI would read them
// out, so they are dropped, and [pause] becomes an ellipsis so the pause stays.
export function spokenText(script:string){
  return script.replace(/\[\s*pause\s*\]/gi,' … ').replace(/\[[^\]]*\]/g,' ').replace(/\s+/g,' ').replace(/\s+([,.!?;:])/g,'$1').trim();
}

const words=(text:string)=>text.toLowerCase().replace(/[’‘]/g,"'").replace(/[^\p{L}\p{N}' ]+/gu,' ').split(/\s+/).filter(Boolean);
// The share of the script's words (0 to 1) missing from what the voice said, matched in order so a skipped
// sentence counts even when its words appear elsewhere.
export function scriptMismatch(script:string,transcript:string){
  const expected=words(script),heard=words(transcript);
  if(!expected.length) return 0;
  // Longest common subsequence, two rows at a time: scripts are a few hundred words.
  let previous=new Array<number>(heard.length+1).fill(0);
  for(const word of expected){const row=[0];for(let j=1;j<=heard.length;j++)row[j]=word===heard[j-1]?previous[j-1]+1:Math.max(previous[j],row[j-1]);previous=row;}
  return Math.round((1-previous[heard.length]/expected.length)*1000)/1000;
}
