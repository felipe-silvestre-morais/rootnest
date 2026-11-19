import type { Pool } from "pg";
import { withContentActor } from "../db/content-context";
import { ContentError } from "@/features/authoring/document";
import { billingIntervals, type BillingInterval } from "@/config/plans";

// A parent's Premium subscription. Payment is mocked: subscribe() always succeeds (see migration 0071).
export type Subscription = { id: string; interval: BillingInterval; status: "active" | "canceled"; startedAt: string; renewsAt: string };
type Row = { id: string; billing_interval: BillingInterval; status: "active" | "canceled"; started_at: Date; current_period_end: Date };
const from = (row: Row): Subscription => ({ id: row.id, interval: row.billing_interval, status: row.status, startedAt: row.started_at.toISOString(), renewsAt: row.current_period_end.toISOString() });

export async function currentSubscription(pool: Pool, actor: string): Promise<Subscription | null> {
  return withContentActor(pool, actor, async client => {
    const row = (await client.query("SELECT * FROM subscription WHERE user_id=$1 AND status='active'", [actor])).rows[0] as Row | undefined;
    return row ? from(row) : null;
  }, "subscription");
}
export async function subscribe(pool: Pool, actor: string, interval: BillingInterval): Promise<Subscription> {
  if (!billingIntervals.includes(interval)) throw new ContentError("Choose monthly or yearly.");
  return withContentActor(pool, actor, async client => from((await client.query("SELECT * FROM subscribe_premium($1)", [interval])).rows[0]), "subscription");
}
export async function cancelSubscription(pool: Pool, actor: string): Promise<{ canceled: boolean }> {
  return withContentActor(pool, actor, async client => ({ canceled: (await client.query("SELECT cancel_premium() AS done")).rows[0].done as boolean }), "subscription");
}
// What the viewer may open: moderators and admins count as premium.
export async function viewerAccess(pool: Pool, actor: string | null): Promise<{ premium: boolean; signedIn: boolean }> {
  if (!actor) return { premium: false, signedIn: false };
  return withContentActor(pool, actor, async client => ({ premium: (await client.query("SELECT app_has_premium() AS premium")).rows[0].premium as boolean, signedIn: true }), "subscription");
}
