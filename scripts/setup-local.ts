import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createPool } from "../src/server/db/connection";
import { runMigrations } from "../src/server/db/migrate";

if ((process.env.APP_ENV ?? "development") !== "development") throw new Error("Local setup is only permitted in development.");
const ownerURL = new URL(process.env.MIGRATION_DATABASE_URL ?? "postgresql://entrello:entrello_local_only@127.0.0.1:5432/entrello");
if (!["localhost","127.0.0.1"].includes(ownerURL.hostname)) throw new Error("Local setup requires a loopback database.");
// "localhost" connections intermittently stalled ~10 s through Docker Desktop's port forwarding; IPv4 loopback never did.
ownerURL.hostname = "127.0.0.1";
const owner = createPool({APP_ENV:"development",DATABASE_URL:ownerURL.toString()});
const testURL = new URL(ownerURL); testURL.pathname="/entrello_test";
if (!(await owner.query("SELECT FROM pg_database WHERE datname='entrello_test'")).rowCount) await owner.query("CREATE DATABASE entrello_test");
const quote = (value: string) => `"${value.replaceAll('"','""')}"`;
for (const [databaseURL, runtimeRole] of [[ownerURL,"entrello_runtime"],[testURL,"entrello_test_runtime"]] as const) {
  const pool = createPool({APP_ENV:"development",DATABASE_URL:databaseURL.toString()});
  try {
    await runMigrations(pool);
    const password = "entrello_local_runtime_only";
    if (!(await pool.query("SELECT FROM pg_roles WHERE rolname=$1",[runtimeRole])).rowCount) {
      const statement=(await pool.query("SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD %L',$1::text,$2::text)",[runtimeRole,password])).rows[0].format;
      await pool.query(statement);
    }
    await pool.query(`GRANT USAGE ON SCHEMA public TO ${quote(runtimeRole)}`);
    await pool.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON auth_user,auth_session,auth_account,auth_verification,auth_rate_limit,auth_email_outbox TO ${quote(runtimeRole)}`);
    await pool.query(`GRANT SELECT ON app_profile TO ${quote(runtimeRole)}`);
    await pool.query(`GRANT entrello_content TO ${quote(runtimeRole)}`);
    await pool.query(`GRANT SELECT,UPDATE,DELETE ON media_deletion TO ${quote(runtimeRole)}`);
    await pool.query(`GRANT EXECUTE ON FUNCTION reclaim_abandoned_media() TO ${quote(runtimeRole)}`);
    // Deletion cleanup is narrowly scoped by the authenticated user argument.
    const cleanupExists = await pool.query("SELECT to_regprocedure('delete_private_parent_content(text)') AS found");
    if(cleanupExists.rows[0].found) await pool.query(`GRANT EXECUTE ON FUNCTION delete_private_parent_content(text) TO ${quote(runtimeRole)}`);
  } finally { await pool.end(); }
}
// The read-only monitoring login used by the local OpenTelemetry Collector and Grafana (compose profile
// "observability"). It sees aggregates (monitoring.* functions), Postgres statistics and pseudonymous analytics only.
if (!(await owner.query("SELECT FROM pg_roles WHERE rolname='entrello_monitor'")).rowCount) {
  await owner.query("CREATE ROLE entrello_monitor LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD 'entrello_local_monitor_only'");
}
await owner.query("GRANT entrello_monitoring, pg_monitor TO entrello_monitor");
await owner.query("ALTER ROLE entrello_monitor SET search_path=monitoring,public");
// Slow-query statistics. The extension needs shared_preload_libraries=pg_stat_statements (compose.yaml).
if ((await owner.query("SELECT current_setting('shared_preload_libraries') LIKE '%pg_stat_statements%' AS loaded")).rows[0].loaded) {
  await owner.query("CREATE EXTENSION IF NOT EXISTS pg_stat_statements");
}
await owner.end();
let current=""; try { current=await readFile(".env.local","utf8"); } catch {}
const localURL = new URL(ownerURL); localURL.username="entrello_runtime"; localURL.password="entrello_local_runtime_only";
const runtimeTestURL = new URL(testURL); runtimeTestURL.username="entrello_test_runtime"; runtimeTestURL.password="entrello_local_runtime_only";
const values: Record<string,string> = {
  APP_ENV:"development", APP_URL:"http://127.0.0.1:3000", DATABASE_URL:localURL.toString(), MIGRATION_DATABASE_URL:ownerURL.toString(),
  TEST_DATABASE_URL:runtimeTestURL.toString(), TEST_MIGRATION_DATABASE_URL:testURL.toString(), DATABASE_SSL_MODE:"disable",
  BETTER_AUTH_SECRET:process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_SECRET.length>=32 ? process.env.BETTER_AUTH_SECRET : randomBytes(48).toString("base64url"), SMTP_HOST:"127.0.0.1",SMTP_PORT:"1025", SMTP_FROM:"Entrello <hello@entrello.test>",
  S3_ENDPOINT:'http://127.0.0.1:8333',S3_REGION:'us-east-1',S3_BUCKET:'entrello-local',S3_ACCESS_KEY_ID:'entrello_local',S3_SECRET_ACCESS_KEY:'entrello_local_storage_only'
};
const kept = current.split(/\r?\n/).filter(line=>!Object.keys(values).some(key=>line.startsWith(`${key}=`)));
await writeFile(".env.local",`${kept.join("\n").trim()}\n${Object.entries(values).map(([key,value])=>`${key}=${value}`).join("\n")}\n`);
console.log("Local migrations, least-privilege runtime roles and ignored development configuration are ready.");
