import { isIP } from "node:net";

type HeaderSource = { get(name: string): string | null };

// The visitor's address, from the one header the deployment's ingress overwrites (AUTH_TRUSTED_IP_HEADER).
// Only a single valid address counts. A list such as "1.2.3.4, 5.6.7.8" means a proxy appended to what the
// client sent, so its first entry is the client's own claim and must not choose a rate-limit bucket.
export function trustedClientIp(headers: HeaderSource, env: Record<string, string | undefined> = process.env) {
  const name = env.AUTH_TRUSTED_IP_HEADER;
  if (!name) return null;
  const value = headers.get(name)?.trim() ?? "";
  return isIP(value) ? value.toLowerCase() : null;
}
