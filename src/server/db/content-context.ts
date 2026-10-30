import type { Pool, PoolClient } from "pg";

// Call only with a server-verified actor (or null for public reads), never a form owner ID.
export async function withContentActor<T>(pool: Pool, actor: string | null, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE rootnest_content");
    await client.query("SELECT set_config('rootnest.user_id',$1,true)",[actor ?? ""]);
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
