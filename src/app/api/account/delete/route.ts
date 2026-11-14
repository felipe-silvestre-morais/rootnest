import { getAuth } from "@/server/auth";
import { currentParent } from "@/server/auth/session";
import { readAuthConfig } from "@/config/auth";
import { consumeLimit } from "@/server/auth/rate-limit";
import { getPool } from "@/server/db/client";
import { boundedText,InvalidBody } from "@/server/auth/request-body";
import { track } from "@/server/analytics/track";
import { log } from "@/server/observability";

export async function POST(request:Request) {
  try {
    if(!readAuthConfig(process.env).trustedOrigins.includes(request.headers.get("origin")??"")) return Response.json({message:"Please use your account page to make this request."},{status:403});
    const parent=await currentParent(request.headers);
    if(!parent) return Response.json({message:"Please sign in first."},{status:401});
    const raw=await boundedText(request,2048);
    const body=JSON.parse(raw);
    if(body.confirmed!==true || typeof body.password!=="string" || body.password.length>128 || !body.password) return Response.json({message:"Confirm your password and that you want to delete your account."},{status:400});
    const limit=await consumeLimit(getPool(),`delete:${parent.id}`,5,900);
    if(!limit.allowed) return Response.json({message:"Too many attempts. Please wait a few minutes and try again."},{status:429});
    try {await getAuth().api.verifyPassword({body:{password:body.password},headers:request.headers});}
    catch {return Response.json({message:"That password doesn't match. Your account has not been deleted."},{status:401});}
    const response=await getAuth().api.deleteUser({body:{password:body.password},headers:request.headers,asResponse:true});
    // The account is gone, so the event carries no reference to it.
    if(response.ok) track(getPool(),"account_delete",{headers:request.headers});
    response.headers.set("Cache-Control","no-store");
    return response;
  } catch(error) {
    if(error instanceof InvalidBody || error instanceof SyntaxError) return Response.json({message:"Check the form and try again."},{status:error instanceof InvalidBody ? error.status:400});
    log.error("api.operation_failed",error,{area:"account_delete"});
    return Response.json({message:"We couldn't delete your account. Please try again shortly."},{status:503});
  }
}
