import { randomInt } from "node:crypto";
import { isIP } from "node:net";
import { getAuth } from "@/server/auth";
import { readAuthConfig } from "@/config/auth";
import { getPool } from "@/server/db/client";
import { consumeLimit } from "@/server/auth/rate-limit";
import { boundedText,InvalidBody } from "@/server/auth/request-body";
import { deliverOutbox } from "@/server/auth/outbox";

const allowed = new Set(["sign-up/email","sign-in/email","sign-out","get-session","verify-email","send-verification-email","request-password-reset","reset-password","reset-password/","update-user","change-password"]);
async function handle(request: Request) {
  try {
    const pathname=new URL(request.url).pathname.slice("/api/auth/".length).replace(/\/+$/,"");
    const started=Date.now();
    // Reset links first visit /reset-password/:token before redirecting to the app.
    if (!allowed.has(pathname) && !/^reset-password\/[A-Za-z0-9_-]+$/.test(pathname)) return Response.json({message:"This account action isn't available."},{status:404});
    const config=readAuthConfig(process.env);
    let serializedBody: string | undefined;
    if(request.method==="POST") {
      if(!config.trustedOrigins.includes(request.headers.get("origin") ?? "")) return Response.json({message:"Please use Rootnest to make this request."},{status:403});
      const raw=await boundedText(request);
      serializedBody=raw;
      let body: Record<string,unknown>;
      try { body=JSON.parse(raw); if(!body || typeof body!=="object" || Array.isArray(body)) throw new Error(); } catch { return Response.json({message:"Check the form and try again."},{status:400}); }
      if((pathname==="sign-up/email" || pathname==="update-user") && (typeof body.name!=="string" || body.name.trim().length<1 || body.name.trim().length>80)) return Response.json({message:"Use a name between 1 and 80 characters."},{status:400});
      if(pathname==="sign-up/email" && body.parentConfirmed!==true) return Response.json({message:"Confirm that you're an adult creating this parent account."},{status:400});
      if("role" in body || "userId" in body || "emailVerified" in body) return Response.json({message:"Those account fields cannot be changed here."},{status:400});
      if(typeof body.email==="string") {
        const limits=await consumeLimit(getPool(),`email:${pathname}:${body.email.trim().toLowerCase()}`,pathname==="sign-in/email" ? 8 : 4,15*60);
        if(!limits.allowed) return Response.json({message:"Too many attempts. Please wait a few minutes and try again."},{status:429,headers:{"Retry-After":String(limits.retryAfter)}});
      }
    }
    const sanitizedHeaders=new Headers(request.headers);
    // Forwarded headers are only trusted when explicitly configured at deployment.
    sanitizedHeaders.delete("x-rootnest-client-ip");
    const trustedHeader=process.env.AUTH_TRUSTED_IP_HEADER;
    const ip=trustedHeader ? request.headers.get(trustedHeader) : (config.development ? "127.0.0.1" : "unknown");
    if(!config.development && (!ip || !isIP(ip))) return Response.json({message:"Account access is temporarily unavailable. Please try again shortly."},{status:503});
    sanitizedHeaders.set("x-rootnest-client-ip",ip ?? "unknown");
    const response=await getAuth().handler(new Request(request.url,{method:request.method,headers:sanitizedHeaders,body:serializedBody}));
    if(config.development && request.method==="POST" && response.ok && ["sign-up/email","request-password-reset","send-verification-email"].includes(pathname)) {
      // The auth transaction has committed. Production uses the durable worker.
      setImmediate(()=>{void deliverOutbox(getPool(),config).catch(()=>console.error("Local account email delivery needs attention."));});
    }
    if(["request-password-reset","send-verification-email","sign-up/email"].includes(pathname)) {
      // SMTP is outside the request; flatten small database-path timing differences too.
      const delay=500+randomInt(50)-(Date.now()-started);
      if(delay>0) await new Promise(resolve=>setTimeout(resolve,delay));
    }
    response.headers.set("Cache-Control","no-store");
    return response;
  } catch(error) {
    if(error instanceof InvalidBody) return Response.json({message:error.message},{status:error.status});
    console.error("An authentication operation could not complete.");
    return Response.json({message:"We couldn't complete that request. Please try again shortly."},{status:503});
  }
}
export const GET=handle;
export const POST=handle;
