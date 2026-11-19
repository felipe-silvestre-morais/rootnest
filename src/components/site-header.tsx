"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X, Compass, BookHeart, Route, CircleUserRound, ShieldCheck, Heart, Newspaper, Crown } from "lucide-react";
import { Brand } from "./brand";
import { authClient } from "@/lib/auth-client";
import { OccasionDecor } from "./occasions/occasion-decor";

const destinations = [{ href: "/explore", label: "Explore", icon: Compass }, { href: "/library", label: "My Library", icon: BookHeart }, { href: "/plan", label: "My Plan", icon: Route }, { href: "/blog", label: "Blog", icon: Newspaper }];
const welcomeDestinations = [{ href: "/#a-real-lesson", label: "Our approach", icon: Compass }, { href: "/#how-it-works", label: "How it works", icon: BookHeart }, { href: "/#for-teachers", label: "For teachers", icon: Route }, { href: "/blog", label: "Blog", icon: Newspaper }, { href: "/about", label: "About us", icon: Heart }];

const BLOG_SEEN = "entrello-blog-seen";

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const {data:session}=authClient.useSession();
  const isWelcome = pathname === "/" && !session;
  const trigger = useRef<HTMLButtonElement>(null);
  // Staff see a link to the admin control centre; the role lives on the server only.
  const actor = session?.user.id;
  const [staff, setStaff] = useState<{ actor: string; allowed: boolean; premium: boolean } | null>(null);
  useEffect(() => {
    if (!actor) return;
    const controller = new AbortController();
    void fetch("/api/account/role", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (response.ok) { const data = await response.json(); setStaff({ actor, allowed: data.role === "admin" || data.role === "moderator", premium: data.premium === true }); }
    }).catch(() => {});
    return () => controller.abort();
  }, [actor]);
  const isStaff = !!actor && staff?.actor === actor && staff.allowed;
  // Subscribers (and staff, whose role opens everything) see a Premium marker; everyone else a Pricing link.
  const isPremium = !!actor && staff?.actor === actor && staff.premium;
  // A small badge on Blog while the newest post is less than a week old, until this browser opens the blog.
  const [newPost, setNewPost] = useState<string | null>(null);
  const onBlog = pathname === "/blog" || pathname.startsWith("/blog/");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/blog/latest", { signal: controller.signal }).then(response => response.ok ? response.json() : null).then(data => {
      const id = data?.post?.id as string | undefined;
      if (!id) return;
      let seen: string | null = null;
      try { seen = localStorage.getItem(BLOG_SEEN); } catch { /* Private windows may block storage. */ }
      if (seen !== id) setNewPost(id);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!onBlog || !newPost) return;
    try { localStorage.setItem(BLOG_SEEN, newPost); } catch { /* The badge then just hides for this visit. */ }
    const timer = setTimeout(() => setNewPost(null));
    return () => clearTimeout(timer);
  }, [onBlog, newPost]);
  const blogBadge = !!newPost && !onBlog;
  return <header className="site-header">
    <div className="container header-inner" onKeyDown={event => {
      if (event.key === "Escape" && open) { setOpen(false); trigger.current?.focus(); }
    }}>
      <Brand />
      <button ref={trigger} type="button" className="menu-toggle" aria-expanded={open} aria-controls="main-navigation"
        aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        {blogBadge && !open && <span className="nav-badge menu-badge" aria-hidden="true" />}
      </button>
      <nav id="main-navigation" aria-label="Main navigation" className={`main-nav ${open ? "is-open" : ""}`}>
        {(isWelcome ? welcomeDestinations : destinations).map(item => <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
          aria-current={pathname === item.href || (item.href === "/blog" && pathname.startsWith("/blog/")) ? "page" : undefined} className="nav-link">{!isWelcome && <item.icon size={18} aria-hidden="true" />}{item.label}{item.href === "/blog" && blogBadge && <span className="nav-badge"><span className="sr-only">, new post</span></span>}</Link>)}
        {!isPremium && !isWelcome && <Link href="/pricing" onClick={() => setOpen(false)} aria-current={pathname.startsWith("/pricing") ? "page" : undefined} className="nav-link"><Crown size={18} aria-hidden="true" />Pricing</Link>}
        {isWelcome && <Link href="/pricing" onClick={() => setOpen(false)} aria-current={pathname.startsWith("/pricing") ? "page" : undefined} className="nav-link">Pricing</Link>}
        {isStaff && <Link href="/admin" onClick={() => setOpen(false)} aria-current={pathname.startsWith("/admin") ? "page" : undefined} className="nav-link nav-admin"><ShieldCheck size={18} aria-hidden="true" />Admin</Link>}
        <Link href={isWelcome ? "/explore" : "/help"} className="mobile-help" aria-current={pathname === "/help" ? "page" : undefined} onClick={() => setOpen(false)}>{isWelcome ? "Explore lessons" : "How it works"}</Link>
        <div className="mobile-account-actions">{session ? <Link href="/account" className="button button-secondary" onClick={()=>setOpen(false)}>My account</Link> : <><Link href="/sign-in" className="button button-secondary" onClick={()=>setOpen(false)}>Sign in</Link><Link href="/sign-up" className="button button-primary" onClick={()=>setOpen(false)}>Join Entrello</Link></>}</div>
      </nav>
      <div className="header-account">{session ? <Link href="/account" className="button button-secondary"><CircleUserRound size={18} aria-hidden="true" />My account{isPremium && <span className="premium-badge premium-badge-sm header-premium"><Crown size={12} aria-hidden="true" />Premium</span>}</Link> : <><Link href="/sign-in" className="header-sign-in">Sign in</Link><Link href="/sign-up" className="button button-primary">Join Entrello</Link></>}</div>
    </div>
    <OccasionDecor slot="garland" /><OccasionDecor slot="hangers" />
  </header>;
}
