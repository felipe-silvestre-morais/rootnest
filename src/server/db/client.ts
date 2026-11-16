import "server-only";
import type { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createPool } from "./connection";

const globalDb = globalThis as unknown as { entrelloPool?: Pool };

// Lazy by design: building or browsing the foundation never opens a database connection.
export function getPool() {
  if (!globalDb.entrelloPool) {
    globalDb.entrelloPool = createPool();
  }
  return globalDb.entrelloPool;
}
export function getDatabase() { return drizzle(getPool()); }
