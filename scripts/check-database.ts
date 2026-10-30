import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { readDatabaseConfig } from "../src/config/database";

let pool: Pool | undefined;
try {
  const config = readDatabaseConfig(process.env);
  if (config.ssl && typeof config.ssl === "object" && process.env.DATABASE_CA_FILE) {
    config.ssl.ca = readFileSync(process.env.DATABASE_CA_FILE, "utf8");
  }
  pool = new Pool({ ...config, max: 1, connectionTimeoutMillis: 5000 });
  const result = await pool.query("SELECT 1 AS ready");
  if (result.rows[0]?.ready !== 1) throw new Error();
  console.log("PostgreSQL is ready.");
} catch {
  console.error("PostgreSQL readiness failed. Check database availability, DATABASE_URL and TLS settings. Credentials were not logged.");
  process.exitCode = 1;
} finally {
  await pool?.end();
}
