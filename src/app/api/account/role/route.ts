import { currentParent } from "@/server/auth/session";
import { getPool } from "@/server/db/client";
import { viewerAccess } from "@/server/subscriptions/service";
// The signed-in account's role, so the header can offer staff the admin area, and whether Premium is open,
// so it shows a Premium marker instead of the Pricing link.
export async function GET(request:Request) {
  const parent=await currentParent(request.headers);
  const premium=parent?(await viewerAccess(getPool(),parent.id)).premium:false;
  return Response.json({role:parent?.role??null,premium},{headers:{"Cache-Control":"no-store"}});
}
