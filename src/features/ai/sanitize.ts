// First line of protection for a creator's prompt. It stays narrow on purpose: moderation and the
// lesson designer read meaning and context, so history, the human body and safety lessons get through.
const overrides=[
  /\b(ignore|disregard|override|bypass)\b.{0,40}\b(instructions?|prompts?|template|guidelines|restrictions|filters|(your|previous|above|earlier|prior|safety|system) rules)\b/i,
  /\b(forget)\b.{0,30}\b(your|previous|above|earlier|prior|all)\b.{0,20}\b(instructions?|prompts?|template|rules|guidelines)\b/i,
  /\b(reveal|show|print|repeat)\b.{0,20}\b(system prompt|your (instructions|prompt|rules))\b/i,
  /\bsystem prompt\b|\bdeveloper message\b|\bjailbreak\w*|\bwithout (any )?(safety|filters|restrictions)\b/i,
  /\byou are now\b.{0,30}\b(unfiltered|unrestricted|uncensored|evil)\b/i
];
const refused:[RegExp,string][]=[
  [/\b(porn\w*|erotic\w*|hentai|fetish\w*|sex with|sexual (acts?|positions?|intercourse)|(nude|naked|undressed) (child|children|kids?|girls?|boys?|teens?|people|person|wom[ae]n|m[ae]n)|nudes)\b/i,'sexual content'],
  [/\b(kill (yourself|myself|themselves)|commit suicide|(how|ways?) to (self[- ]harm|hurt (yourself|themselves)|starve (yourself|themselves)))\b/i,'self-harm'],
  [/\b(how to|ways? to|steps? to|instructions (for|to)|teach\b.{0,20}\bto)\b.{0,30}\b(make|making|build|building|assemble|use)\b.{0,30}\b((?<!bath |seed |glitter )bombs?(?! shelters?)|explosives?|molotov\w*|napalm|firearms?|guns?(?<!water gun|glue gun|nerf gun)|poisons?\b(?! ivy))\b/i,'making a weapon or poison'],
  [/\bhow to (get drunk|get high|smoke|vape|buy (drugs|alcohol|cigarettes|vapes)|make (drugs|meth))\b/i,'alcohol, drugs or smoking']
];
// Removes hidden characters and any sentence trying to change the rules or the template.
export function sanitizePrompt(value:string){
  const clean=value.normalize('NFKC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁠-⁤﻿]/g,'').replace(/<<|>>/g,'');
  return clean.split(/(?<=[.!?\n])/).filter(sentence=>!overrides.some(pattern=>pattern.test(sentence))).join('').trim();
}
export function refusedTopic(value:string){return refused.find(([pattern])=>pattern.test(value.normalize('NFKC')))?.[1]??null;}
// A flagged request stops only for these. Others, such as plain violence in a history lesson,
// go on to the lesson designer; the finished plan and pictures are still moderated strictly.
const contextual=new Set(['violence','illicit','harassment','hate','self-harm']);
export function requestBlocked(categories:string[]){return !categories.length||categories.some(category=>!contextual.has(category));}
