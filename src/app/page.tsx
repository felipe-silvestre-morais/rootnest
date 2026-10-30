import Link from "next/link";
import { redirect } from "next/navigation";
import { currentParent } from "@/server/auth/session";
import { continueLearning } from "@/server/plans/progress";
import { getPool } from "@/server/db/client";
import { ContinueCard } from "@/components/plans/continue-card";

export const dynamic = "force-dynamic";
export const metadata = { title: "Continue learning", robots: { index: false, follow: true } };
// Visitors and parents without children go straight to Explore (Spec 18).
export default async function HomePage() {
  const parent = await currentParent();
  if (!parent) redirect("/explore");
  const cards = await continueLearning(getPool(), parent.id);
  if (!cards.length) redirect("/explore");
  return <div className="container continue-page">
    <header className="library-heading"><h1>Continue learning</h1><p>Pick up where you left off, at your own pace. Marking a lesson done records that you did it together. It isn&apos;t a test.</p></header>
    <div className="continue-grid">{cards.map(card => <ContinueCard key={card.child.id} card={card} />)}</div>
    <p className="continue-more"><Link className="text-link" href="/explore">Explore lessons</Link><Link className="text-link" href="/plan">My Plan</Link></p>
  </div>;
}
