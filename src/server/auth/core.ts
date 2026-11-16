import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { readAuthConfig } from "@/config/auth";
import { user,session,account,verification,rateLimit } from "../db/schema";
import { enqueueEmail } from "./outbox";
import { consumeLimit } from "./rate-limit";
import { track } from "../analytics/track";
import { log } from "../observability/log";

export function createParentAuth(pool: Pool, config: ReturnType<typeof readAuthConfig>, enqueuePool: Pool) {
  // Email callbacks can run inside an auth transaction. Never acquire a second
  // connection from that same pool: concurrent signups could exhaust it.
  if(pool===enqueuePool) throw new Error("Email enqueue requires a separate connection pool.");
  async function send(user:{id:string;email:string},subject:string,text:string,expiresIn:number){
    try {await enqueueEmail(enqueuePool,config,{to:user.email,subject,text},expiresIn,user.id);}
    catch(error) {log.error("email.queue_failed",error);}
  }
  return betterAuth({
    appName:"Entrello",baseURL:config.baseURL,secret:config.secret,trustedOrigins:config.trustedOrigins,
    database:drizzleAdapter(drizzle(pool),{provider:"pg",schema:{user,session,account,verification,rateLimit},transaction:true}),
    emailAndPassword:{
      enabled:true,disableSignUp:!config.publicRegistration,requireEmailVerification:true,autoSignIn:false,
      minPasswordLength:12,maxPasswordLength:128,resetPasswordTokenExpiresIn:1800,revokeSessionsOnPasswordReset:true,
      async sendResetPassword({user,url}) { await send(user,"Reset your Entrello password",`A password reset was requested for your Entrello account.\n\nChoose a new password: ${url}\n\nThis link expires in 30 minutes. If this wasn't you, you can ignore this email.`,1800); }
    },
    emailVerification:{
      sendOnSignUp:true,sendOnSignIn:false,autoSignInAfterVerification:false,expiresIn:86400,
      async sendVerificationEmail({user,url}) { await send(user,"Confirm your Entrello email",`Welcome to Entrello.\n\nConfirm your email address: ${url}\n\nThis link expires in 24 hours. If you didn't create this account, you can ignore this email.`,86400); }
    },
    user:{deleteUser:{enabled:true}},
    session:{expiresIn:7*24*3600,updateAge:24*3600,freshAge:300,cookieCache:{enabled:false}},
    account:{accountLinking:{enabled:false}},
    advanced:{useSecureCookies:!config.development || config.baseURL.startsWith("https:"),defaultCookieAttributes:{httpOnly:true,sameSite:"lax"},ipAddress:{ipAddressHeaders:["x-entrello-client-ip"]}},
    rateLimit:{enabled:true,window:60,max:120,customRules:{"/get-session":false,"/sign-in/email":{window:60,max:20},"/request-password-reset":{window:60,max:20},"/send-verification-email":{window:60,max:20},"/sign-up/email":{window:60,max:20}},customStorage:{consume:(key,rule)=>consumeLimit(pool,`auth:${key}`,rule.max,rule.window)}},
    databaseHooks:{user:{create:{before:async data=>({data:{...data,name:data.name.trim(),email:data.email.toLowerCase()}}),after:async()=>{track(enqueuePool,"sign_up");}},update:{before:async data=>({data:{...data,...(data.name ? {name:data.name.trim()} : {})}})}}},
    logger:{disabled:true}
  });
}
