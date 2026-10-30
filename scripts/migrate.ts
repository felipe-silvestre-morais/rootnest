import { createPool } from "../src/server/db/connection";
import { runMigrations } from "../src/server/db/migrate";

const pool = createPool({ ...process.env, DATABASE_URL: process.env.MIGRATION_DATABASE_URL });
try { await runMigrations(pool); } finally { await pool.end(); }
