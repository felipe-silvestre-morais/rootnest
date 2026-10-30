import { currentParent } from "@/server/auth/session";
// The signed-in account's role, so the header can offer staff the admin area.
export async function GET(request:Request) {
  const parent=await currentParent(request.headers);
  return Response.json({role:parent?.role??null},{headers:{"Cache-Control":"no-store"}});
}
