import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/bricolage-grotesque";
import "./globals.css";
import { searchIndexing, site, siteOrigin } from "@/config/site";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import {LibraryProvider} from '@/components/library/library-provider';
import {AiActivity} from '@/components/ai/ai-activity';
import {OccasionProvider} from '@/components/occasions/occasion-provider';
import { WebVitals } from "@/components/web-vitals";

// Indexing is opt-in at launch; until then every page asks search engines to stay away.
export function generateMetadata(): Metadata {
  const indexed = searchIndexing();
  return {
    metadataBase: new URL(siteOrigin()),
    title: { default: "Entrello — Learning starts together", template: "%s | Entrello" },
    description: site.description,
    icons: { icon: "/icon.svg" },
    openGraph: { siteName: site.name, locale: "en_GB", type: "website" },
    robots: indexed ? { index: true, follow: true } : { index: false, follow: false }
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" data-scroll-behavior="smooth"><body>
    <a href="#main-content" className="skip-link">Skip to content</a>
    <OccasionProvider><LibraryProvider><SiteHeader />
    <main id="main-content" tabIndex={-1}>{children}</main>
    <SiteFooter /><AiActivity /></LibraryProvider></OccasionProvider>
    <WebVitals />
  </body></html>;
}
