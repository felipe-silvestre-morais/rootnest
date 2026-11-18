import type { PoolClient } from "pg";
import { ContentError } from "@/features/authoring/document";

// Premium access checks, run inside withContentActor so the database knows the actor (migration 0071).
export const premiumMessages = {
  lesson: "This is a Premium lesson. Go Premium to use it.",
  path: "This is a Premium path. Go Premium to use it.",
  audio: "Read-aloud is part of Premium.",
} as const;
// A 403 the pages and buttons can tell apart from other refusals and answer with "Go Premium".
export class PremiumError extends ContentError { readonly premium = true; constructor(message: string) { super(message, 403); } }
export const isPremiumError = (error: unknown) => !!error && typeof error === "object" && (error as { premium?: unknown }).premium === true;

export async function assertLessonOpen(client: PoolClient, revisionId: string) {
  if (!(await client.query("SELECT lesson_open($1) AS open", [revisionId])).rows[0].open) throw new PremiumError(premiumMessages.lesson);
}
export async function assertPathOpen(client: PoolClient, revisionId: string) {
  if (!(await client.query("SELECT path_open($1) AS open", [revisionId])).rows[0].open) throw new PremiumError(premiumMessages.path);
}
export async function assertPremium(client: PoolClient, message: string) {
  if (!(await client.query("SELECT app_has_premium() AS premium")).rows[0].premium) throw new PremiumError(message);
}
export async function lessonIsPremium(client: PoolClient, revisionId: string) {
  return !!(await client.query("SELECT l.premium FROM lesson_revision r JOIN lesson l ON l.id=r.lesson_id WHERE r.id=$1", [revisionId])).rows[0]?.premium;
}
