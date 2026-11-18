export function readAuthConfig(env: Record<string, string | undefined>) {
  const secret = env.BETTER_AUTH_SECRET ?? "";
  if (secret.length < 32) throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters.");
  let url: URL;
  try { url = new URL(env.APP_URL ?? ""); } catch { throw new Error("APP_URL must be an origin without credentials, path or query."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("APP_URL must be an origin without credentials, path or query.");
  }
  const development = (env.APP_ENV ?? env.NODE_ENV ?? "development") === "development";
  const host = env.SMTP_HOST ?? "";
  const from = env.SMTP_FROM ?? "";
  const port = Number(env.SMTP_PORT ?? "587");
  const loopback = (value: string) => ["localhost", "127.0.0.1", "[::1]"].includes(value);
  if (!development && (url.protocol !== "https:" || loopback(url.hostname) || loopback(host) || !env.SMTP_USER || !env.SMTP_PASSWORD)) {
    throw new Error("Deployed authentication requires an HTTPS APP_URL and a remote SMTP sender.");
  }
  if(!development && !/^[a-z0-9-]+$/.test(env.AUTH_TRUSTED_IP_HEADER??"")) throw new Error("Set AUTH_TRUSTED_IP_HEADER to the header overwritten by your trusted ingress.");
  if (development && url.protocol !== "https:" && !loopback(url.hostname)) throw new Error("HTTP authentication is restricted to local development.");
  if (!host || !from.includes("@") || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Configure a valid SMTP host, port and sender.");
  const localMail = development && loopback(host);
  return {
    baseURL: url.origin, secret, development,
    publicRegistration: development || env.AUTH_PUBLIC_REGISTRATION === "true",
    trustedOrigins: development ? [...new Set([url.origin, url.origin.replace("localhost", "127.0.0.1"), url.origin.replace("127.0.0.1", "localhost")])] : [url.origin],
    smtp: { host, port, from, secure: port === 465, requireTLS: !localMail, user: env.SMTP_USER, password: env.SMTP_PASSWORD }
  };
}
export function safeReturnPath(destination: string | undefined) {
  // Blog posts too, so a family who signed in to give a heart lands back on the post. Only our own simple paths.
  if (destination && /^\/blog(\/[a-z0-9-]{1,220})?$/.test(destination)) return destination;
  // Pricing, and the mock checkout for one billing interval, for a visitor who chose a plan before signing in.
  if (destination && /^\/pricing(\/checkout\?interval=(month|year))?$/.test(destination)) return destination;
  return ["/account", "/library", "/plan"].includes(destination ?? "") ? destination! : "/account";
}
