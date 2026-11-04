import Link from "next/link";
import { LandingPage } from "@/components/landing-page";
import { currentParent } from "@/server/auth/session";
import { myPlan } from "@/server/plans/service";
import { dayKey } from "@/features/plans/calendar";
import { getPool } from "@/server/db/client";
import { ContinueCard } from "@/components/plans/continue-card";
import { searchCatalogue } from "@/server/catalogue/service";
import { browsePaths } from "@/server/paths/service";
import { noFilters } from "@/features/catalogue/filters";

// The first cards Explore would show anyone, so the landing page matches what parents find next.
async function Landing() {
  const pool = getPool(), [results, paths] = await Promise.all([searchCatalogue(pool, noFilters), browsePaths(pool, {})]);
  return <LandingPage lessons={results.lessons.slice(0, 3)} path={paths[0] ?? null} />;
}

export const dynamic = "force-dynamic";
export const metadata = { title: "Learning starts together", description: "Turn everyday curiosity into moments that matter. Discover reviewed, printable lessons for parents, teachers and curious children aged 3–13.", alternates: { canonical: "/" } };
// Visitors meet Rootnest; parents with an active plan pick up where they left off.
export default async function HomePage() {
  const parent = await currentParent();
  if (!parent) return <Landing />;
  const { entries } = await myPlan(getPool(), parent.id);
  if (!entries.length) return <Landing />;
  return <div className="container continue-page">
    <header className="library-heading"><h1>Continue learning</h1><p>Pick up where you left off, at your own pace. Marking a lesson done records that you did it together. It isn&apos;t a test.</p></header>
    <div className="continue-grid"><ContinueCard entries={entries} serverToday={dayKey()} /></div>
    <p className="continue-more"><Link className="text-link" href="/explore">Explore lessons</Link><Link className="text-link" href="/plan">My Plan</Link></p>
  </div>;
}
