import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { readDatabaseConfig } from "../../config/database";
import { log } from "../observability/log";
import { trackPool } from "./pool-metrics";

// `name` labels the pool in metrics (main, auth, worker). It is never part of the connection.
export function createPool(env: Record<string, string | undefined> = process.env, max = 8, name = "main") {
  const config = readDatabaseConfig(env);
  if (config.ssl && typeof config.ssl === "object" && env.DATABASE_CA_FILE) config.ssl.ca = readFileSync(env.DATABASE_CA_FILE, "utf8");
  const pool = new Pool({ ...config, max, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000 });
  pool.on("error", error => log.error("db.connection_interrupted", error, { pool: name }));
  trackPool(pool, name, max);
  return pool;
}
