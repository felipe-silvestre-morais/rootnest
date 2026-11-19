"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download,ShieldCheck,LogOut,Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import {ButtonLink} from '@/components/ui/button';
import {clearStudioDrafts} from '@/components/studio/draft-recovery';

export function AccountSettings({name,email,role,creator,plan}:{name:string;email:string;role:string;creator?:React.ReactNode;plan?:React.ReactNode}) {
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [deleting,setDeleting]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  async function signOut(){await authClient.signOut();clearStudioDrafts();router.push("/explore");router.refresh();}
  async function save(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setMessage("");
    try {
      const result=await authClient.updateUser({name:String(new FormData(event.currentTarget).get("name")??"").trim()});
      if(result.error) setError(result.error.status===400 ? "Use a name between 1 and 80 characters.":"We couldn't update your name. Please try again."); else {setMessage("Your name has been updated.");router.refresh();}
    } catch {setError("We couldn't connect. Please try again.");} finally {setBusy(false);}
  }
  async function erase(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setMessage("");
    try {
      const password=String(new FormData(event.currentTarget).get("password")??"");
      const response=await fetch("/api/account/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password,confirmed})});
      const result=await response.json();
      if(!response.ok) {setError(result.message||"We couldn't delete your account. Please try again.");return;}
      await authClient.signOut();clearStudioDrafts();router.push("/goodbye");router.refresh();
    } catch {setError("We couldn't complete that request. Please try again.");} finally {setBusy(false);}
  }
  return <div className="container account-page"><div className="account-title"><div><span className="section-kicker">A little space of your own</span><h1>Your parent account</h1></div><Button variant="secondary" onClick={signOut}><LogOut size={17} aria-hidden="true" />Sign out</Button></div>
    {(role==='admin'||role==='moderator')&&<section className="settings-card admin-account-link"><div><p className="admin-bar-label"><ShieldCheck size={16} aria-hidden="true"/>Entrello staff · {role==='admin'?'Administrator':'Moderator'}</p><h2>Admin control centre</h2><p>Lesson Studio, editorial review, the path workshop, moderation and beta readiness are all in one place, separate from your parent account.</p></div><ButtonLink href="/admin">Open the control centre</ButtonLink></section>}
    {error&&<p className="form-error" role="alert">{error}</p>}{message&&<p className="form-notice" role="status">{message}</p>}
    {plan}
    <div className="account-columns"><section className="settings-card"><h2>Your details</h2><p className="settings-intro">Just the information we need for your parent account.</p><form className="account-form" onSubmit={save}><div className="form-field"><label htmlFor="display-name">Your name</label><input id="display-name" name="name" defaultValue={name} required minLength={1} maxLength={80} autoComplete="name" /></div><div className="form-field"><label htmlFor="account-email">Email address</label><input id="account-email" value={email} readOnly type="email" /><p className="field-help"><ShieldCheck size={15} aria-hidden="true" />Email confirmed · {role==='parent'?'Parent account':`${role} account`}</p></div><Button disabled={busy} type="submit">Save name</Button></form></section>
    <section className="settings-card"><h2>Your information, in your hands</h2><p className="settings-intro">Download a copy of your profile and any learning content you&apos;ve created. Passwords and security tokens are never included.</p><a className="button button-secondary" href="/api/account/export" download="entrello-account.json"><Download size={17} aria-hidden="true" />Download my data</a><div className="account-security-note"><h3>Need a new password?</h3><p>We&apos;ll send a secure link to your email.</p><a href="/forgot-password" className="text-link">Reset my password</a></div></section></div>
    {creator}
    <section className="settings-card danger-zone"><h2>Delete your account</h2><p>This permanently removes your account, My Plan, your own paths, unpublished lessons and other private learning content. Lessons Entrello has published stay available, credited “Made by a Entrello parent”. Download anything you want to keep first.</p>
      {!deleting ? <Button variant="secondary" onClick={()=>setDeleting(true)}><Trash2 size={17} aria-hidden="true" />Delete my account</Button> : <form className="account-form" onSubmit={erase}><div className="form-field"><label htmlFor="delete-password">Current password</label><input id="delete-password" name="password" type="password" autoComplete="current-password" required maxLength={128} /></div><label className="checkbox-field"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} required /><span>I understand this permanently deletes my account and private content.</span></label><div className="button-row"><Button type="submit" disabled={busy||!confirmed} className="button-danger">Permanently delete my account</Button><Button type="button" variant="secondary" onClick={()=>{setDeleting(false);setConfirmed(false);setError("");}}>Keep my account</Button></div></form>}
    </section>
  </div>;
}
