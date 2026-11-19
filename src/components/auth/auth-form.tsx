"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye,EyeOff,Mail,Heart } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

type Mode="sign-in"|"sign-up"|"forgot"|"reset"|"verify";
export function AuthForm({mode,next="/account",token,notice}:{mode:Mode;next?:string;token?:string;notice?:string}) {
  const router=useRouter();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  const [showPassword,setShowPassword]=useState(false);
  const signup=mode==="sign-up";
  const signin=mode==="sign-in";
  const reset=mode==="reset";
  const title=signin ? "Welcome back, explorer." : signup ? "A little learning starts here." : mode==="forgot" ? "Let's find your way back." : reset ? "A fresh start." : "Confirm your email";
  const passwordMode=signin||signup||reset;

  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setPending(true);setError("");setSuccess("");
    const form=new FormData(event.currentTarget);
    const email=String(form.get("email")??"").trim();
    const password=String(form.get("password")??"");
    try {
      if(signin) {
        const result=await authClient.signIn.email({email,password,callbackURL:next});
        if(result.error) {
          if(result.error.code==="EMAIL_NOT_VERIFIED") setError("Please confirm your email before signing in. You can request a fresh email below.");
          else if(result.error.status===429) setError("Too many attempts. Please wait a few minutes and try again.");
          else if((result.error.status??0)>=500) setError("We couldn't sign you in right now. Please try again shortly.");
          else setError("That email and password don't match. Check them or reset your password.");
          return;
        }
        router.push(next);return;
      }
      const origin=window.location.origin,verified=`${origin}/sign-in?verified=1${next!=="/account"?`&next=${encodeURIComponent(next)}`:""}`;
      const path=signup ? "sign-up/email" : mode==="forgot" ? "request-password-reset" : reset ? "reset-password" : "send-verification-email";
      const body=signup ? {name:String(form.get("name")??"").trim(),email,password,parentConfirmed:form.get("parentConfirmed")==="on",callbackURL:verified} :
        reset ? {token,newPassword:password} : mode==="forgot" ? {email,redirectTo:`${origin}/reset-password`} : {email,callbackURL:`${origin}/sign-in?verified=1`};
      const response=await fetch(`/api/auth/${path}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!response.ok) {
        const detail=await response.json().catch(()=>({}));
        if(response.status===429) setError("Too many attempts. Please wait a few minutes and try again.");
        else if(reset) setError("That reset link has expired or was already used. Request a new link below.");
        else setError(detail.message || "We couldn't complete that request. Please try again shortly.");
        return;
      }
      if(reset) { router.push("/sign-in?reset=1");router.refresh();return; }
      setSuccess(signup ? "signup" : mode==="forgot" ? "If an account uses that email, a reset link is on its way." : "If that email needs confirmation, a fresh link is on its way.");
    } catch {setError("We couldn't connect. Please try again shortly.");} finally {setPending(false);}
  }

  if(success==="signup") return <section className="auth-card auth-success"><div className="auth-icon"><Mail size={34} aria-hidden="true" /></div><h1>Check your inbox</h1><p>We&apos;ve sent a link to confirm your email. Open it to finish creating your parent account.</p><p className="auth-small">Can&apos;t find it? Check your spam folder or request another email.</p><Link className="button button-primary" href="/sign-in">Go to sign in</Link><Link className="text-link" href="/verify-email">Send a fresh verification email</Link></section>;

  const invalidReset=reset&&!token;
  return <section className="auth-card">
    <div className="auth-icon"><Heart size={29} aria-hidden="true" /></div>
    <h1>{title}</h1>
    <p className="auth-intro">{signin ? "Sign in to your parent account and make room for more discoveries." : signup ? "Create your parent account. No child details needed." : mode==="forgot" ? "Enter your email and we'll send a link to reset your password." : reset ? "Choose a new password to keep your account safe." : "Request a fresh link to confirm your email address."}</p>
    {notice&&<p className="form-notice" role="status">{notice}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {success&&<p className="form-notice" role="status">{success}</p>}
    {invalidReset ? <div className="availability-note"><strong>You&apos;ll need a reset link.</strong><p>Request a fresh email to choose a new password.</p><Link href="/forgot-password" className="text-link">Send me a reset link</Link></div> : <form onSubmit={submit} className="account-form">
      {signup&&<div className="form-field"><label htmlFor="parent-name">Your name</label><input id="parent-name" name="name" autoComplete="name" required minLength={1} maxLength={80} /></div>}
      {!reset&&<div className="form-field"><label htmlFor="email">Email address</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254} inputMode="email" /></div>}
      {passwordMode&&<div className="form-field"><label htmlFor="password">{reset ? "New password" : "Password"}</label><div className="password-field"><input id="password" name="password" type={showPassword ? "text":"password"} autoComplete={signin ? "current-password":"new-password"} required minLength={signin ? 1:12} maxLength={128} aria-describedby={!signin ? "password-help":undefined} /><button type="button" aria-label={showPassword ? "Hide password":"Show password"} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={20} aria-hidden="true" />:<Eye size={20} aria-hidden="true" />}</button></div>{!signin&&<p id="password-help" className="field-help">Use at least 12 characters. A memorable phrase works well.</p>}</div>}
      {signup&&<label className="checkbox-field"><input type="checkbox" name="parentConfirmed" required /><span>I am a parent or adult caregiver creating this account.</span></label>}
      <Button type="submit" disabled={pending}>{pending ? "Please wait…" : signin ? "Sign in" : signup ? "Create my account" : mode==="forgot" ? "Send reset link" : reset ? "Save new password":"Send verification email"}</Button>
    </form>}
    <div className="auth-links">
      {signin&&<><Link href="/forgot-password">Forgot your password?</Link><Link href="/verify-email">Need a new verification email?</Link><p>New to Entrello? <Link href="/sign-up">Create a parent account</Link></p></>}
      {signup&&<><p>Already have an account? <Link href="/sign-in">Sign in</Link></p><Link href="/privacy">How we look after your information</Link></>}
      {(!signin&&!signup)&&<><Link href="/sign-in">Back to sign in</Link>{reset&&<Link href="/forgot-password">Request a new reset link</Link>}</>}
    </div>
  </section>;
}
