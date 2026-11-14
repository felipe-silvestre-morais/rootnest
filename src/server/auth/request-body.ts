export class InvalidBody extends Error {
  name='InvalidBody';
  constructor(public status:number) {super(status===413 ? "That request is too large.":"Check the form and try again.");}
}
export async function boundedText(request:Request,maxBytes=16384) {
  const declared=Number(request.headers.get("content-length")??0);
  if(declared>maxBytes) throw new InvalidBody(413);
  if(!request.body) return "";
  const reader=request.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0,text="";
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>maxBytes) {await reader.cancel();throw new InvalidBody(413);}
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  } catch(error) {if(error instanceof InvalidBody) throw error;throw new InvalidBody(400);}
  finally {reader.releaseLock();}
}
