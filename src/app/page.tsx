import Link from "next/link";
import { LandingPage } from "@/components/landing-page";
import { currentParent } from "@/server/auth/session";
import { myPlan } from "@/server/plans/service";
import { dayKey } from "@/features/plans/calendar";
import { getPool } from "@/server/db/client";
import { ContinueCard } from "@/components/plans/continue-card";
import { explorePaths, landingLesson, landingPath } from "@/server/catalogue/explore-cache";
import { lessonPath } from "@/features/catalogue/filters";
import { landingLessonId, landingPathId } from "@/config/landing";

// The real lesson in the landing photos and a real learning path; any path Explore would show stands in if that one is gone.
async function Landing() {
  // Every visitor sees the same landing content, so it is shared for a few seconds (server/catalogue/explore-cache).
  const pool = getPool(), [found, chosenPath] = await Promise.all([landingLesson(pool, landingLessonId), landingPath(pool, landingPathId)]);
  const path = chosenPath ?? (await explorePaths(pool, {}, null))[0] ?? null, l = found?.lesson;
  const lesson = l ? { revisionId: l.id, href: lessonPath(l.title, l.lesson_id), title: l.title, description: l.description, subject: l.subject, ageMin: l.age_min, ageMax: l.age_max, minutes: l.minutes, pages: found.pages.length, guidance: l.parent_guidance ?? "", answers: l.answers ?? [] } : null;
  return <LandingPage lesson={lesson} path={path} />;
}

export const dynamic = "force-dynamic";
export const metadata = { title: "Learning starts together", description: "Turn everyday curiosity into moments that matter. Discover reviewed, printable lessons for parents, teachers and curious children aged 3–13.", alternates: { canonical: "/" } };
// Visitors meet Entrello; parents with an active plan pick up where they left off.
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
