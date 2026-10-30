import nodemailer from "nodemailer";
import type { readAuthConfig } from "@/config/auth";

export function createMailer(config: ReturnType<typeof readAuthConfig>) {
  const { smtp }=config;
  const transport=nodemailer.createTransport({
    host:smtp.host,port:smtp.port,secure:smtp.secure,requireTLS:smtp.requireTLS,
    auth:smtp.user && smtp.password ? {user:smtp.user,pass:smtp.password} : undefined,
    connectionTimeout:10_000,greetingTimeout:10_000,socketTimeout:15_000,
    tls:{rejectUnauthorized:true},logger:false,debug:false
  });
  return {
    verify:()=>transport.verify(),
    async send(to:string,subject:string,text:string) {
      await transport.sendMail({from:smtp.from,to,subject,text,disableFileAccess:true,disableUrlAccess:true});
    }
  };
}
