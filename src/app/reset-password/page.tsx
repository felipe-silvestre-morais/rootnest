import { AuthForm } from "@/components/auth/auth-form";
export const metadata={title:"Choose a new password"};
export default async function ResetPasswordPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const params=await searchParams;
  return <div className="container auth-page"><AuthForm mode="reset" token={typeof params.token==="string" ? params.token:undefined} notice={params.error ? "That reset link has expired or is no longer valid. Request a fresh link below.":undefined} /></div>;
}
