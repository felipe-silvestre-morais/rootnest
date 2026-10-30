import { AuthForm } from "@/components/auth/auth-form";
import { safeReturnPath } from "@/config/auth";
export const metadata={title:"Sign in"};
export default async function SignInPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const params=await searchParams;
  const notice=params.verified==="1" ? "Your email is confirmed. You can sign in now." : params.reset==="1" ? "Your password is reset. You can sign in now." : params.error ? "That confirmation link is no longer valid. Request a new verification email below." : undefined;
  return <div className="container auth-page"><AuthForm mode="sign-in" next={safeReturnPath(typeof params.next==="string" ? params.next:undefined)} notice={notice} /></div>;
}
