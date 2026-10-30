import { AuthForm } from "@/components/auth/auth-form";
export const metadata={title:"Confirm your email"};
export default function VerifyEmailPage(){return <div className="container auth-page"><AuthForm mode="verify" /></div>;}
