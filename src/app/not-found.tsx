import { Compass } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
export default function NotFound() {
  return <section className="container empty-page"><div className="empty-illustration"><Compass size={64} strokeWidth={1.4} aria-hidden="true" /></div><h1>Let&apos;s find your next lesson</h1><p>That page isn&apos;t here. Explore our lessons to find a fresh place to start.</p><ButtonLink href="/explore">Back to Explore</ButtonLink></section>;
}
