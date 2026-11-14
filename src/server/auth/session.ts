import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./index";
import { getPool } from "../db/client";
import { noteActor } from "../observability/context";
import { trackActiveDay } from "../analytics/track";

// Pages and their layouts both ask; one lookup per request is enough (API routes pass their own headers).
const pageParent=cache(async()=>parentFrom(await headers()));
export async function currentParent(requestHeaders?: Headers) { return requestHeaders ? parentFrom(requestHeaders) : pageParent(); }
async function parentFrom(incoming: Headers) {
  if (!incoming.get("cookie")?.includes("better-auth")) return null;
  const session=await getAuth().api.getSession({headers:incoming});
  if (!session || !session.user.emailVerified) return null;
  const profile=await getPool().query("SELECT role FROM app_profile WHERE user_id=$1",[session.user.id]);
  if (!profile.rowCount) return null;
  const role=profile.rows[0].role as "parent"|"moderator"|"admin";
  // Logs in this request carry a pseudonymous reference and the role; analytics counts one active day.
  noteActor(session.user.id,role);
  trackActiveDay(getPool(),session.user.id,incoming);
  return { ...session.user,role };
}
export async function requireParent() {
  const parent=await currentParent();
  if (!parent) redirect("/sign-in");
  return parent;
}
