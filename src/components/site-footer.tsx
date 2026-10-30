import Link from "next/link";
import { Brand } from "./brand";

export function SiteFooter() {
  return <footer className="site-footer"><div className="container footer-inner">
    <div><Brand /><p>Small lessons. A world of discovery.</p></div>
    <nav aria-label="Footer navigation"><Link href="/help">How it works</Link><Link href="/privacy">Privacy</Link></nav>
    <p className="footer-note">For parents, teachers, and curious minds aged 3–13.</p>
  </div></footer>;
}
