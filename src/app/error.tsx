"use client";
import { Button, ButtonLink } from "@/components/ui/button";
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <section className="container empty-page"><h1>This page couldn&apos;t load</h1><p>Try loading it again, or return to Explore to choose another lesson.</p>{error.digest ? <p className="muted">If you contact us, mention reference <code>{error.digest}</code>.</p> : null}<div className="button-row"><Button onClick={retry}>Try again</Button><ButtonLink href="/explore" variant="secondary">Back to Explore</ButtonLink></div></section>;
}
