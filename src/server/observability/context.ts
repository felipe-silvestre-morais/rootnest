import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac } from "node:crypto";
import { trace } from "@opentelemetry/api";

export type ContextField = string | number | boolean | null | undefined;
const store = new AsyncLocalStorage<Record<string, ContextField>>();

/** Runs work with extra fields on every log line it writes (worker jobs: job_kind, job_id). */
export function withLogContext<T>(fields: Record<string, ContextField>, run: () => T): T {
  return store.run({ ...store.getStore(), ...fields }, run);
}
export function logContext() { return store.getStore(); }

// A stable pseudonymous reference for an account: an HMAC of the account id with a key derived from the
// auth secret, so the same parent can be followed across logs or analytics without storing who they are.
// Different purposes use different keys, so a log reference can't be joined to an analytics reference.
const keys = new Map<string, Buffer>();
function key(purpose: "log" | "analytics") {
  let value = keys.get(purpose);
  if (!value) {
    const secret = process.env.OBSERVABILITY_ACTOR_SECRET ?? process.env.BETTER_AUTH_SECRET ?? "rootnest-development-only";
    value = createHmac("sha256", secret).update(`rootnest-${purpose}-actor-v1`).digest();
    keys.set(purpose, value);
  }
  return value;
}
export function actorRef(userId: string, purpose: "log" | "analytics" = "log") {
  return createHmac("sha256", key(purpose)).update(userId).digest("base64url").slice(0, 16);
}

// Pages and API routes resolve the signed-in parent once per request (auth/session.ts). Remember who it was
// for that request's trace, so every log line in the same request carries actor_ref and actor_role.
type Actor = { ref: string; role: string };
const actors = new Map<string, Actor>();
const MAX_ACTORS = 5000;
export function noteActor(userId: string, role: string) {
  const traceId = trace.getActiveSpan()?.spanContext().traceId;
  if (!traceId) return;
  if (actors.size >= MAX_ACTORS) actors.delete(actors.keys().next().value as string);
  actors.set(traceId, { ref: actorRef(userId, "log"), role });
}
export function actorForTrace(traceId: string | undefined) { return traceId ? actors.get(traceId) : undefined; }
