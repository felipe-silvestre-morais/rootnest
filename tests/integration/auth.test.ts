import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createPool } from "@/server/db/connection";
import { createParentAuth } from "@/server/auth/core";
import { consumeLimit } from "@/server/auth/rate-limit";
import { readAuthConfig } from "@/config/auth";
import { deliverOutbox } from "@/server/auth/outbox";

if(!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")) throw new Error("Use an isolated test database.");
const pool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL});
const enqueuePool=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL},2);
const owner=createPool({...process.env,DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL});
const config=readAuthConfig(process.env);
const auth=createParentAuth(pool,config,enqueuePool);
const email=`auth-${randomUUID()}@example.test`;
const password="My test password 123!";
const nextPassword="My new password 456!";
const networkId=randomUUID().replaceAll("-","");
const testIP=`2001:db8:${networkId.slice(0,4)}:${networkId.slice(4,8)}::1`;
let cookie="";

async function request(path:string, body?:Record<string,unknown>, cookies=cookie) {
  return auth.handler(new Request(`${config.baseURL}/api/auth/${path}`,{
    method:body ? "POST":"GET",headers:{origin:config.baseURL,"content-type":"application/json",cookie:cookies,"x-entrello-client-ip":testIP},body:body ? JSON.stringify(body):undefined
  }));
}
async function mailLink(subject:string) {
  await deliverOutbox(pool,config);
  const inbox=await (await fetch("http://127.0.0.1:8025/api/v1/messages")).json();
  const message=inbox.messages.find((item:{Subject:string;To:{Address:string}[]})=>item.Subject===subject && item.To.some(to=>to.Address===email));
  expect(message,"Expected a real SMTP message in the local inbox").toBeDefined();
  const detail=await(await fetch(`http://127.0.0.1:8025/api/v1/message/${message.ID}`)).json();
  const link=detail.Text.match(/https?:\/\/\S+/)?.[0];
  expect(link).toBeDefined();
  return link as string;
}
afterAll(async()=>{await owner.query("DELETE FROM auth_user WHERE email=$1",[email]);await pool.end();await enqueuePool.end();await owner.end();});

describe("real parent authentication and captured SMTP",()=>{
  it("creates only a parent profile and blocks sign-in until email is verified",async()=>{
    const response=await request("sign-up/email",{name:"Test Parent",email,password,callbackURL:`${config.baseURL}/sign-in?verified=1`});
    expect(response.status,JSON.stringify(await response.clone().json())).toBe(200);
    expect((await pool.query("SELECT p.role,u.\"emailVerified\" FROM app_profile p JOIN auth_user u ON u.id=p.user_id WHERE email=$1",[email])).rows).toEqual([{role:"parent",emailVerified:false}]);
    expect((await request("sign-in/email",{email,password})).status).toBe(403);
    const link=await mailLink("Confirm your Entrello email");
    const verified=await auth.handler(new Request(link));
    expect([200,302]).toContain(verified.status);
    const signed=await request("sign-in/email",{email,password});
    expect(signed.status).toBe(200);
    cookie=signed.headers.getSetCookie().map(value=>value.split(";")[0]).join("; ");
    expect(cookie).toContain("better-auth");
    expect((await(await request("get-session")).json()).user.email).toBe(email);
  });
  it("updates the parent name and cannot promote the app profile role",async()=>{
    expect((await request("update-user",{name:"Updated Parent"})).status).toBe(200);
    expect((await(await request("get-session")).json()).user.name).toBe("Updated Parent");
    await expect(pool.query("UPDATE app_profile SET role='admin' WHERE user_id=(SELECT id FROM auth_user WHERE email=$1)",[email])).rejects.toMatchObject({code:"42501"});
  });
  it("resets the password once and invalidates every old session",async()=>{
    expect((await request("request-password-reset",{email,redirectTo:`${config.baseURL}/reset-password`})).status).toBe(200);
    const link=await mailLink("Reset your Entrello password");
    const redirect=await auth.handler(new Request(link));
    const token=new URL(redirect.headers.get("location")!).searchParams.get("token");
    expect(token).toBeTruthy();
    expect((await request("reset-password",{token,newPassword:nextPassword})).status).toBe(200);
    expect(await(await request("get-session")).json()).toBeNull();
    expect((await request("reset-password",{token,newPassword:password})).status).toBe(400);
    expect((await request("sign-in/email",{email,password})).status).toBe(401);
    const signed=await request("sign-in/email",{email,password:nextPassword});
    expect(signed.status).toBe(200);
    cookie=signed.headers.getSetCookie().map(value=>value.split(";")[0]).join("; ");
  });
  it("rejects an expired reset and generic responses do not expose unknown accounts",async()=>{
    expect((await request("request-password-reset",{email,redirectTo:`${config.baseURL}/reset-password`})).status).toBe(200);
    const link=await mailLink("Reset your Entrello password");
    const redirect=await auth.handler(new Request(link));
    const token=new URL(redirect.headers.get("location")!).searchParams.get("token");
    await owner.query('UPDATE auth_verification SET "expiresAt"=now()-interval \'1 minute\' WHERE value=(SELECT id FROM auth_user WHERE email=$1)',[email]);
    expect((await request("reset-password",{token,newPassword:password})).status).toBe(400);
    const missing=await request("request-password-reset",{email:`absent-${randomUUID()}@example.test`,redirectTo:`${config.baseURL}/reset-password`});
    expect(missing.status).toBe(200);
  });
  it("enforces persistent limits atomically under concurrent requests",async()=>{
    const key=`concurrency-test-${randomUUID()}`;
    const results=await Promise.all(Array.from({length:12},()=>consumeLimit(pool,key,3,60)));
    expect(results.filter(result=>result.allowed)).toHaveLength(3);
    expect(results.filter(result=>!result.allowed).every(result=>result.retryAfter!>0)).toBe(true);
  });
  it("keeps recovery generic during SMTP failure and retains encrypted retryable mail",async()=>{
    const broken=createParentAuth(pool,{...config,smtp:{...config.smtp,port:1}},enqueuePool);
    const recovery=(target:string)=>broken.handler(new Request(`${config.baseURL}/api/auth/request-password-reset`,{method:"POST",headers:{origin:config.baseURL,"content-type":"application/json","x-entrello-client-ip":testIP},body:JSON.stringify({email:target,redirectTo:`${config.baseURL}/reset-password`})}));
    const known=await recovery(email),unknown=await recovery(`unknown-${randomUUID()}@example.test`);
    expect(known.status).toBe(200);expect(unknown.status).toBe(200);
    expect(await known.json()).toEqual(await unknown.json());
    await deliverOutbox(pool,{...config,smtp:{...config.smtp,port:1}});
    const pending=(await pool.query("SELECT payload,status,attempts FROM auth_email_outbox WHERE status='pending' AND attempts>0 ORDER BY created_at DESC LIMIT 1")).rows[0];
    expect(pending).toBeDefined();expect(pending.payload).not.toContain(email);expect(pending.payload).not.toContain("reset-password");
  });
  it("queues verification mail when concurrent signup fills the auth pool",async()=>{
    const small=createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL},1);
    const concurrent=createParentAuth(small,config,enqueuePool);
    const emails=Array.from({length:3},()=>`parallel-${randomUUID()}@example.test`);
    try {
      const responses=await Promise.all(emails.map(target=>concurrent.handler(new Request(`${config.baseURL}/api/auth/sign-up/email`,{method:"POST",headers:{origin:config.baseURL,"content-type":"application/json","x-entrello-client-ip":testIP},body:JSON.stringify({name:"Concurrent Parent",email:target,password})}))));
      expect(responses.map(response=>response.status)).toEqual([200,200,200]);
      const queued=await pool.query("SELECT o.id FROM auth_email_outbox o JOIN auth_user u ON u.id=o.user_id WHERE u.email=ANY($1) AND o.status='pending'",[emails]);
      expect(queued.rowCount).toBe(3);
    } finally {await owner.query("DELETE FROM auth_user WHERE email=ANY($1)",[emails]);await small.end();}
  });
});
