import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { readDatabaseConfig } from "../../config/database";

export function createPool(env: Record<string, string | undefined> = process.env, max = 8) {
  const config = readDatabaseConfig(env);
  if (config.ssl && typeof config.ssl === "object" && env.DATABASE_CA_FILE) config.ssl.ca = readFileSync(env.DATABASE_CA_FILE, "utf8");
  const pool = new Pool({ ...config, max, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000 });
  pool.on("error", () => console.error("Database connection interrupted."));
  return pool;
}
