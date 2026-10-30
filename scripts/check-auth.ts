import { readAuthConfig } from "../src/config/auth";
import { createMailer } from "../src/server/auth/email";
try {
  const config=readAuthConfig(process.env);
  await createMailer(config).verify();
  if(!config.development&&!process.env.AUTH_TRUSTED_IP_HEADER) throw new Error("Configure the proxy-owned client IP header before deployment.");
  console.log("Authentication configuration and SMTP connectivity are ready. No email was sent.");
} catch {console.error("Authentication readiness failed. Check origin, secret, SMTP/TLS and trusted-proxy configuration. Secrets were not logged.");process.exitCode=1;}
