import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readDatabaseConfig } from "@/config/database";
import { createPool } from "@/server/db/connection";
import { withContentActor } from "@/server/db/content-context";
import { approveForTest, imagePageForTest, withdrawForTest } from "./editorial-helpers";

const url = process.env.TEST_MIGRATION_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test")) throw new Error("Content integration tests require an isolated *_test database.");
const pool = new Pool(readDatabaseConfig({ ...process.env, DATABASE_URL: url }));
const runtime = createPool({...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL},1);
const alice = `alice-${randomUUID()}`;
const bob = `bob-${randomUUID()}`;
const admin = `admin-${randomUUID()}`;
let topic: string;

async function asActor(client: PoolClient, id: string | null) {
  await client.query("SET LOCAL ROLE rootnest_content");
  await client.query("SELECT set_config('rootnest.user_id', $1, true)", [id ?? ""]);
}
async function transaction(run: (client: PoolClient) => Promise<void>) {
  const client = await pool.connect();
  await client.query("BEGIN");
  try { await run(client); } finally { await client.query("ROLLBACK"); client.release(); }
}

beforeAll(async () => {
  for (const id of [alice, bob, admin]) await pool.query('INSERT INTO auth_user(id,name,email,"emailVerified","createdAt","updatedAt") VALUES($1,$1,$2,true,now(),now())', [id, `${id}@example.test`]);
  await pool.query("UPDATE app_profile SET role='admin' WHERE user_id=$1", [admin]);
  await pool.query("INSERT INTO subject(id,name) VALUES('test-maths','Test Maths') ON CONFLICT DO NOTHING");
  const result = await pool.query("INSERT INTO topic(subject_id,slug,title) VALUES('test-maths',$1,'Shapes') RETURNING id", [randomUUID()]);
  topic = result.rows[0].id;
});
afterAll(async () => {
  if (topic) await pool.query("DELETE FROM topic WHERE id=$1", [topic]);
  await pool.query("DELETE FROM auth_user WHERE id=ANY($1)", [[alice, bob, admin]]);
  await pool.end();
  await runtime.end();
});

async function draft(client: PoolClient, owner = alice, min = 3, max = 5) {
  const lesson = (await client.query("INSERT INTO lesson(owner_id,primary_topic_id) VALUES($1,$2) RETURNING id", [owner, topic])).rows[0].id;
  const revision = (await client.query("INSERT INTO lesson_revision(lesson_id,revision_number,title,age_min,age_max,objectives) VALUES($1,1,'Shapes',$2,$3,'[\"Find shapes\"]') RETURNING id", [lesson,min,max])).rows[0].id;
  return { lesson, revision };
}

describe("real PostgreSQL ownership and revision rules", () => {
  it("clears actor context on reused runtime connections after success and failure",async()=>{
    await withContentActor(runtime,alice,async client=>{expect((await client.query("SELECT current_setting('rootnest.user_id') AS actor")).rows[0].actor).toBe(alice);});
    await expect(withContentActor(runtime,bob,async()=>{throw new Error("Abort transaction");})).rejects.toThrow("Abort transaction");
    const state=(await runtime.query("SELECT current_user AS role,current_setting('rootnest.user_id',true) AS actor")).rows[0];
    expect(state.role).toBe("rootnest_test_runtime");expect(state.actor || "").toBe("");
  });
  // Admins may use any lesson (migration 0047); publishing the path still needs every lesson published.
  it("lets an admin put another parent's private lesson in a draft path",async()=>{
    await expect(transaction(async client=>{
      const {lesson,revision}=await draft(client,alice);
      const path=(await client.query("INSERT INTO learning_path(owner_id,subject_id) VALUES($1,'test-maths') RETURNING id",[admin])).rows[0].id;
      const pathRevision=(await client.query("INSERT INTO path_revision(path_id,revision_number,title,age_min,age_max) VALUES($1,1,'Review path',3,13) RETURNING id",[path])).rows[0].id;
      await asActor(client,admin);
      expect((await client.query("INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,1)",[pathRevision,lesson,revision])).rowCount).toBe(1);
    })).resolves.toBeUndefined();
  });
  it("rejects page documents without a structured blocks array",async()=>{
    await expect(transaction(async client=>{const {revision}=await draft(client);await client.query("INSERT INTO lesson_page(revision_id,page_number,content) VALUES($1,1,$2)",[revision,{}]);})).rejects.toMatchObject({code:"23514"});
  });
  it("cannot bypass frozen revision deletion by deleting its parent identity",async()=>{
    await expect(transaction(async client=>{
      const {lesson,revision}=await draft(client);
      await imagePageForTest(client,revision,alice);
      await asActor(client,admin);await approveForTest(client,revision,'private');
      await asActor(client,alice);await client.query("DELETE FROM lesson WHERE id=$1",[lesson]);
    })).rejects.toMatchObject({code:"23514"});
  });
  it("erases private frozen content with an account while preserving public revision history anonymously",async()=>transaction(async client=>{
    const privateDraft=await draft(client);
    const publicDraft=await draft(client);
    for(const revision of [privateDraft.revision,publicDraft.revision]) await imagePageForTest(client,revision,alice);
    await asActor(client,admin);
    await approveForTest(client,privateDraft.revision,'private');
    await approveForTest(client,publicDraft.revision,'public');
    await client.query("RESET ROLE");
    await client.query("DELETE FROM auth_user WHERE id=$1",[alice]);
    expect((await client.query("SELECT id FROM lesson_revision WHERE id=$1",[privateDraft.revision])).rows).toEqual([]);
    expect((await client.query("SELECT owner_id FROM lesson WHERE id=$1",[publicDraft.lesson])).rows).toEqual([{owner_id:null}]);
  }));
  it("isolates private drafts between parents and anonymous readers", async () => transaction(async client => {
    const { lesson } = await draft(client);
    await asActor(client, bob);
    expect((await client.query("SELECT id FROM lesson WHERE id=$1", [lesson])).rows).toEqual([]);
    expect((await client.query("UPDATE lesson SET origin='ai' WHERE id=$1 RETURNING id", [lesson])).rows).toEqual([]);
    await asActor(client, null);
    expect((await client.query("SELECT id FROM lesson WHERE id=$1", [lesson])).rows).toEqual([]);
    await asActor(client, alice);
    expect((await client.query("SELECT id FROM lesson WHERE id=$1", [lesson])).rows).toHaveLength(1);
  }));
  it("rejects invalid ages and a parent attempting publication approval", async () => {
    await expect(transaction(async client => { await draft(client,alice,2,13); })).rejects.toMatchObject({ code: "23514" });
    await expect(transaction(async client => { const {revision}=await draft(client); await asActor(client,alice); await client.query("UPDATE lesson_revision SET status='approved',visibility='public' WHERE id=$1",[revision]); })).rejects.toBeDefined();
  });
  it("requires printable pages before approval and freezes approved pages", async () => {
    await expect(transaction(async client => { const {revision}=await draft(client); await asActor(client,admin); await approveForTest(client,revision); })).rejects.toMatchObject({ code: "23514" });
    await expect(transaction(async client => { const {revision}=await draft(client); await client.query("INSERT INTO lesson_page(revision_id,page_number,content) VALUES($1,1,$2)",[revision,{blocks:[{type:"text",text:"Legacy"}]}]); await asActor(client,admin); await approveForTest(client,revision); })).rejects.toMatchObject({ code: "23514" });
    await expect(transaction(async client => { const {revision}=await draft(client); await asActor(client,admin); await client.query("UPDATE lesson_revision SET status='approved',visibility='public' WHERE id=$1",[revision]); })).rejects.toMatchObject({ code: "23514" });
    await transaction(async client => {
      const { revision }=await draft(client);
      await imagePageForTest(client,revision,alice);
      await asActor(client,admin);
      await approveForTest(client,revision);
      await asActor(client,null);
      expect((await client.query("SELECT id FROM lesson_revision WHERE id=$1",[revision])).rows).toHaveLength(1);
      await asActor(client,admin);
      await client.query("SAVEPOINT frozen");
      await expect(client.query("UPDATE lesson_page SET alt_text='Changed after approval' WHERE revision_id=$1",[revision])).rejects.toMatchObject({code:"23514"});
      await client.query("ROLLBACK TO SAVEPOINT frozen");
      await client.query("SAVEPOINT unexplained");
      await expect(client.query("UPDATE lesson_revision SET status='withdrawn' WHERE id=$1",[revision])).rejects.toMatchObject({code:"23514"});
      await client.query("ROLLBACK TO SAVEPOINT unexplained");
      await withdrawForTest(client,revision);
      await asActor(client,null);
      expect((await client.query("SELECT id FROM lesson_revision WHERE id=$1",[revision])).rows).toEqual([]);
    });
  });
  it("pins path items to a revision and rejects duplicate logical lessons or private public dependencies", async () => transaction(async client => {
    const {lesson,revision}=await draft(client);
    const path=(await client.query("INSERT INTO learning_path(owner_id,subject_id) VALUES($1,'test-maths') RETURNING id",[alice])).rows[0].id;
    const pathRevision=(await client.query("INSERT INTO path_revision(path_id,revision_number,title,age_min,age_max) VALUES($1,1,'Shapes path',3,13) RETURNING id",[path])).rows[0].id;
    await client.query("INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,1)",[pathRevision,lesson,revision]);
    await client.query("SAVEPOINT duplicate");
    await expect(client.query("INSERT INTO path_item(path_revision_id,lesson_id,lesson_revision_id,position) VALUES($1,$2,$3,2)",[pathRevision,lesson,revision])).rejects.toMatchObject({code:"23505"});
    await client.query("ROLLBACK TO SAVEPOINT duplicate");
    await asActor(client,admin);
    await client.query("SAVEPOINT publication");
    await expect(client.query("UPDATE path_revision SET status='approved',visibility='public' WHERE id=$1",[pathRevision])).rejects.toMatchObject({code:"23514"});
    await client.query("ROLLBACK TO SAVEPOINT publication");
    expect((await client.query("SELECT lesson_revision_id FROM path_item WHERE path_revision_id=$1",[pathRevision])).rows[0].lesson_revision_id).toBe(revision);
  }));
});
