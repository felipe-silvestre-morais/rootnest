// One plain question replaces separate origin, licence and rights fields; the answers fill those stored values.
export const pageSources={
  own:{label:'I made it myself',hint:'You drew, wrote or designed it.'},
  ai:{label:'Made with AI',hint:'It came from an AI image tool.',detail:'Which AI tool?'},
  permission:{label:'Someone gave me permission',hint:'The owner said you can use it here.',detail:'Who owns it?'},
  free:{label:'Free to use',hint:'Public domain or a Creative Commons licence.',detail:'Creator and link to the source'}
} as const;
export type PageSource=keyof typeof pageSources;
export const freeLicences={'Public domain':'Public domain','CC0':'CC0 (no rights reserved)','CC BY':'CC BY (credit the creator)','CC BY-SA':'CC BY-SA (credit the creator and share alike)'} as const;
export type FreeLicence=keyof typeof freeLicences;
// The AI tools people use most for page images; ChatGPT is the default. "other" asks for the name instead.
export const aiTools=['ChatGPT','Google Gemini','Microsoft Copilot','Midjourney','Adobe Firefly','Canva','Leonardo.Ai','Ideogram','Stable Diffusion','Grok'] as const;
export const OTHER_AI_TOOL='other';
export type AiToolChoice=typeof aiTools[number]|typeof OTHER_AI_TOOL;
// The tool name stored in the rights statement: the chosen tool, or what the person typed for another one.
export function aiToolName(choice:AiToolChoice,typed:string){return choice===OTHER_AI_TOOL?typed.trim():choice;}
export function pageRights(source:PageSource,detail:string,free:FreeLicence):{origin:string;licence:string;rights:string}{
  const value=detail.trim();
  switch(source){
    case 'own':return {origin:'human',licence:'Original work',rights:'Made by the person who uploaded it'};
    case 'ai':return {origin:'ai',licence:'AI-generated',rights:`Made with ${value}`};
    case 'permission':return {origin:'licensed',licence:'Used with permission',rights:`Used with permission from ${value}`};
    case 'free':return {origin:'licensed',licence:free,rights:`${free}. Source: ${value}`};
  }
}
