import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";

export async function runMigrations(pool: Pool) {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(68194205)");
    await client.query("CREATE TABLE IF NOT EXISTS entrello_migration(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
    const directory = resolve(process.cwd(), "migrations");
    for (const name of (await readdir(directory)).filter(file => /^\d+_.+\.sql$/.test(file)).sort()) {
      const source = await readFile(resolve(directory,name), "utf8");
      const checksum = createHash("sha256").update(source).digest("hex");
      const previous = await client.query("SELECT checksum FROM entrello_migration WHERE name=$1", [name]);
      if (previous.rowCount) {
        if (previous.rows[0].checksum !== checksum) throw new Error(`Applied migration changed: ${name}`);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(source);
        await client.query("INSERT INTO entrello_migration(name,checksum) VALUES($1,$2)",[name,checksum]);
        await client.query("COMMIT");
      } catch (error) { await client.query("ROLLBACK"); throw error; }
      console.log(`Applied ${name}`);
    }
  } finally { await client.query("SELECT pg_advisory_unlock(68194205)"); client.release(); }
}
