import Link from "next/link";
import { Brand } from "./brand";
import { OccasionDecor } from "./occasions/occasion-decor";
import { OccasionToggle } from "./occasions/occasion-toggle";

export function SiteFooter() {
  return <footer className="site-footer"><div className="container footer-inner">
    <div><Brand /><p>Small lessons. A world of discovery.</p></div>
    <nav aria-label="Footer navigation"><Link href="/about">About us</Link><Link href="/blog">Blog</Link><Link href="/help">How it works</Link><Link href="/privacy">Privacy</Link><Link href="/copyright">Copyright</Link></nav>
    <p className="footer-note">For parents, teachers, and curious minds aged 3–13.</p><OccasionToggle />
  </div><OccasionDecor slot="footer" /></footer>;
}
