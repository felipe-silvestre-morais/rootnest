import type { PoolConfig } from "pg";

export function readDatabaseConfig(env: Record<string, string | undefined>): PoolConfig {
  let url: URL;
  try {
    url = new URL(env.DATABASE_URL ?? "");
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname.length < 2) throw new Error();
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }
  if ([...url.searchParams.keys()].some(key => key.toLowerCase().startsWith("ssl"))) {
    throw new Error("Set TLS through DATABASE_SSL_MODE, not connection-string options.");
  }
  // pg accepts query parameters that override the URL authority (including host).
  // Keep one configuration source so a loopback URL cannot redirect a non-TLS connection.
  if (url.search) throw new Error("Connection-string query options are not supported.");
  const mode = env.DATABASE_SSL_MODE ?? "disable";
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const development = (env.APP_ENV ?? env.NODE_ENV ?? "development") === "development";
  if ((!local || !development) && mode !== "verify-full") {
    throw new Error("Remote and deployed databases require DATABASE_SSL_MODE=verify-full.");
  }
  if (!["disable", "verify-full"].includes(mode)) throw new Error("DATABASE_SSL_MODE must be disable or verify-full.");
  return { connectionString: env.DATABASE_URL, ssl: mode === "verify-full" ? { rejectUnauthorized: true } : false };
}
