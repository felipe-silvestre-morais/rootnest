import "server-only";
import type { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createPool } from "./connection";

const globalDb = globalThis as unknown as { rootnestPool?: Pool };

// Lazy by design: building or browsing the foundation never opens a database connection.
export function getPool() {
  if (!globalDb.rootnestPool) {
    globalDb.rootnestPool = createPool();
  }
  return globalDb.rootnestPool;
}
export function getDatabase() { return drizzle(getPool()); }
