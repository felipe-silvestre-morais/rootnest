import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./index";
import { getPool } from "../db/client";

export async function currentParent(requestHeaders?: Headers) {
  const incoming=requestHeaders ?? await headers();
  if (!incoming.get("cookie")?.includes("better-auth")) return null;
  const session=await getAuth().api.getSession({headers:incoming});
  if (!session || !session.user.emailVerified) return null;
  const profile=await getPool().query("SELECT role FROM app_profile WHERE user_id=$1",[session.user.id]);
  if (!profile.rowCount) return null;
  return { ...session.user,role:profile.rows[0].role as "parent"|"moderator"|"admin" };
}
export async function requireParent() {
  const parent=await currentParent();
  if (!parent) redirect("/sign-in");
  return parent;
}
