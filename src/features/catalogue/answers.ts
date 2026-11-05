// An answer or discussion note is usually a question followed by its short answer ("What does the Sun give us? Light
// and warmth."). The question is shown in bold. Notes without a question mark, or older long notes, show as they are.
export function splitAnswer(text:string):{question:string;answer:string}{
  const value=text.trim(),mark=value.indexOf('?');
  if(mark<1||mark>220) return {question:'',answer:value};
  return {question:value.slice(0,mark+1).trim(),answer:value.slice(mark+1).trim().replace(/^[-–—:]\s*/,'')};
}
