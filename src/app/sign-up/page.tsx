import { AuthForm } from "@/components/auth/auth-form";
import { safeReturnPath } from "@/config/auth";
export const metadata={title:"Create your parent account"};
// next: where the confirmation email's sign-in leads, such as /pricing. Only our own simple paths (safeReturnPath).
export default async function SignUpPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams;
  return <div className="container auth-page"><AuthForm mode="sign-up" next={safeReturnPath(typeof params.next==="string" ? params.next:undefined)} /></div>;
}
