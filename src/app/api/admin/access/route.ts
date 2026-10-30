import { currentParent } from "@/server/auth/session";
export async function GET(request:Request) {
  const parent=await currentParent(request.headers);
  if(!parent) return Response.json({message:"Sign in required."},{status:401});
  if(!["moderator","admin"].includes(parent.role)) return Response.json({message:"Editorial access required."},{status:403});
  return Response.json({allowed:true,role:parent.role},{headers:{"Cache-Control":"no-store"}});
}
