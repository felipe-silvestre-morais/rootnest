"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X, Compass, BookHeart, Route, CircleUserRound, ShieldCheck, Heart } from "lucide-react";
import { Brand } from "./brand";
import { authClient } from "@/lib/auth-client";
import { OccasionDecor } from "./occasions/occasion-decor";

const destinations = [{ href: "/explore", label: "Explore", icon: Compass }, { href: "/library", label: "My Library", icon: BookHeart }, { href: "/plan", label: "My Plan", icon: Route }];
const welcomeDestinations = [{ href: "/#a-real-lesson", label: "Our approach", icon: Compass }, { href: "/#how-it-works", label: "How it works", icon: BookHeart }, { href: "/#for-teachers", label: "For teachers", icon: Route }, { href: "/about", label: "About us", icon: Heart }];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const {data:session}=authClient.useSession();
  const isWelcome = pathname === "/" && !session;
  const trigger = useRef<HTMLButtonElement>(null);
  // Staff see a link to the admin control centre; the role lives on the server only.
  const actor = session?.user.id;
  const [staff, setStaff] = useState<{ actor: string; allowed: boolean } | null>(null);
  useEffect(() => {
    if (!actor) return;
    const controller = new AbortController();
    void fetch("/api/account/role", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (response.ok) { const data = await response.json(); setStaff({ actor, allowed: data.role === "admin" || data.role === "moderator" }); }
    }).catch(() => {});
    return () => controller.abort();
  }, [actor]);
  const isStaff = !!actor && staff?.actor === actor && staff.allowed;
  return <header className="site-header">
    <div className="container header-inner" onKeyDown={event => {
      if (event.key === "Escape" && open) { setOpen(false); trigger.current?.focus(); }
    }}>
      <Brand />
      <button ref={trigger} type="button" className="menu-toggle" aria-expanded={open} aria-controls="main-navigation"
        aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      </button>
      <nav id="main-navigation" aria-label="Main navigation" className={`main-nav ${open ? "is-open" : ""}`}>
        {(isWelcome ? welcomeDestinations : destinations).map(item => <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
          aria-current={pathname === item.href ? "page" : undefined} className="nav-link">{!isWelcome && <item.icon size={18} aria-hidden="true" />}{item.label}</Link>)}
        {isStaff && <Link href="/admin" onClick={() => setOpen(false)} aria-current={pathname.startsWith("/admin") ? "page" : undefined} className="nav-link nav-admin"><ShieldCheck size={18} aria-hidden="true" />Admin</Link>}
        <Link href={isWelcome ? "/explore" : "/help"} className="mobile-help" aria-current={pathname === "/help" ? "page" : undefined} onClick={() => setOpen(false)}>{isWelcome ? "Explore lessons" : "How it works"}</Link>
        <div className="mobile-account-actions">{session ? <Link href="/account" className="button button-secondary" onClick={()=>setOpen(false)}>My account</Link> : <><Link href="/sign-in" className="button button-secondary" onClick={()=>setOpen(false)}>Sign in</Link><Link href="/sign-up" className="button button-primary" onClick={()=>setOpen(false)}>Join Rootnest</Link></>}</div>
      </nav>
      <div className="header-account">{session ? <Link href="/account" className="button button-secondary"><CircleUserRound size={18} aria-hidden="true" />My account</Link> : <><Link href="/sign-in" className="header-sign-in">Sign in</Link><Link href="/sign-up" className="button button-primary">Join Rootnest</Link></>}</div>
    </div>
    <OccasionDecor slot="garland" /><OccasionDecor slot="hangers" />
  </header>;
}
