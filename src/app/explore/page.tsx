import Image from "next/image";
import Link from "next/link";
import { BookOpen, Route, Search } from "lucide-react";
import { LessonCard } from "@/components/lesson-card";
import { DiscoveryChoices } from "@/components/discovery-choices";
import { PathCard } from "@/components/paths/path-card";
import { ResourceTabs } from "@/components/resource-tabs";
import { PAGE_SIZE, catalogueHref, hasFilters, noFilters, parseCatalogueFilters } from "@/features/catalogue/filters";
import { mixForExplore } from "@/features/catalogue/explore-order";
import { favouriteRating } from "@/features/community/reviews";
import { libraryTaste } from "@/server/catalogue/service";
import { exploreLessons, explorePathCount, explorePaths, exploreSubjects } from "@/server/catalogue/explore-cache";
import { pathTaste } from "@/server/paths/service";
import { currentParent } from "@/server/auth/session";
import { getPool } from "@/server/db/client";
import { headers } from "next/headers";
import { track } from "@/server/analytics/track";
import { OccasionDecor } from "@/components/occasions/occasion-decor";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const view = parseCatalogueFilters(await searchParams).view, paths = view === "paths";
  return { title: paths ? "Learning paths" : "Explore", description: paths ? "Lessons in a thoughtful order, from Entrello editors and parents, for children aged 3–13." : "Printable, parent-led lessons for children aged 3–13, reviewed by Entrello editors.", alternates: { canonical: view === "all" ? "/explore" : `/explore?view=${view}` } };
}
export const dynamic = "force-dynamic";

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseCatalogueFilters(await searchParams), pool = getPool();
  // All lists lessons and paths together, so it needs both, each with the parent's saves for the Explore order.
  const showPaths = filters.view === "paths", showAll = filters.view === "all", withPaths = showPaths || showAll, pathFilters = { age: filters.age, subject: filters.subject, from: filters.from, tag: filters.tag, q: filters.q };
  // Step 4 of the Explore order looks at what a signed-in parent has saved.
  const parent = await currentParent(), [lessonTaste, savedPaths] = parent ? await Promise.all([showPaths ? null : libraryTaste(pool, parent.id), withPaths ? pathTaste(pool, parent.id) : null]) : [null, null];
  // Shared results are kept for a few seconds (server/catalogue/explore-cache); only a parent with saves reads fresh.
  const [subjects, results, paths, pathTotal] = await Promise.all([exploreSubjects(pool), exploreLessons(pool, filters, lessonTaste), withPaths ? explorePaths(pool, pathFilters, savedPaths) : null, withPaths ? null : explorePathCount(pool, pathFilters)]);
  const pathCount = paths?.length ?? pathTotal ?? 0;
  const tabs = [{ kind: "all" as const, href: catalogueHref(filters, { view: "all" }, ""), count: results.total + pathCount, current: showAll }, { kind: "lesson" as const, href: catalogueHref(filters, { view: "lessons" }, ""), count: results.total, current: filters.view === "lessons" },{ kind: "path" as const, href: catalogueHref(filters, { view: "paths" }, ""), count: pathCount, current: showPaths }];
  const mixed = showAll ? mixForExplore(results.lessons, paths ?? [], !!filters.q, favouriteRating.ratings).slice(0, PAGE_SIZE * filters.page) : [], mixedTotal = results.total + pathCount;
  const nothingPublished = subjects.every(item => item.lessons === 0), request = await headers();
  // Daily totals only; the search words themselves are never stored.
  const narrowed = [filters.age, filters.subject, filters.type ?? filters.topic ?? filters.time ?? filters.difficulty ?? filters.from ?? filters.tag].filter(Boolean).length;
  if (filters.q) track(pool, "search", { headers: request, actor: parent?.id, dims: { results: results.total + pathCount ? "some" : "none", filtered: narrowed ? "yes" : "no" } });
  else track(pool, "explore_view", { headers: request, actor: parent?.id, dims: { filter: narrowed > 1 ? "mixed" : filters.age ? "age" : filters.subject ? "subject" : narrowed ? "type" : "none" } });
  return <>
    <section className="container discovery-section" id="find-a-lesson" aria-labelledby="discovery-title">
      <header className="explore-banner">
        <div className="explore-banner-copy"><h1 id="discovery-title">Lessons you can lead, moments they’ll remember.</h1><p>Print a simple, step-by-step lesson and learn side by side with a child aged 3–13. Every lesson is checked by our editors, and no teaching experience is needed.</p></div>
        <div className="explore-banner-photo">
          <Image src="/images/landing/learning-together.webp" alt="A mother and daughter sharing a delighted smile as they plant a little seedling together" fill sizes="(max-width: 760px) 92vw, 44vw" preload />
          <OccasionDecor slot="banner" />
          <svg viewBox="0 0 120 240" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H72C104 46 46 92 66 142C80 178 98 204 84 240H0Z" /><path className="explore-banner-trail" d="M84 0C116 46 58 92 78 142C92 178 110 204 96 240" /></svg>
        </div>
      </header>
      <DiscoveryChoices filters={filters} subjects={subjects} />
      <p className="resource-explainer"><span><strong>Lessons</strong> are single activities to do together.</span> <span><strong>Learning paths</strong> link several lessons in order, so a topic grows step by step.</span></p>
      <ResourceTabs id="lessons" tabs={tabs} />
      {showAll ? <>
        <div className="results-heading"><h2 className="results-title">{filters.q ? "Lessons and paths that match" : "Lessons and learning paths"}</h2><span aria-live="polite">{mixedTotal} {mixedTotal === 1 ? "result" : "results"}</span></div>
        {mixed.length > 0 ? <>
          <div className="lesson-grid explore-mixed">{mixed.map(entry => entry.kind === "path" ? <PathCard key={`path-${entry.item.pathId}`} path={entry.item} /> : <LessonCard key={entry.item.lessonId} lesson={entry.item} />)}</div>
          {mixedTotal > mixed.length && <div className="show-more"><Link className="button button-secondary" href={catalogueHref(filters, { page: filters.page + 1 }, "")} scroll={false}>Show more</Link><p className="field-help">Showing {mixed.length} of {mixedTotal}.</p></div>}
        </> : <div className="empty-results"><Search size={30} aria-hidden="true" /><h3>Nothing matches just yet</h3><p>Try a different age, subject or word.</p><Link href={catalogueHref({ ...noFilters, view: "all" })} className="text-link">Clear filters</Link></div>}
      </> : paths ? <>
        <div className="results-heading"><h2 className="results-title">{paths.length} {paths.length === 1 ? "adventure" : "adventures"} to explore</h2><Link className="text-link" href="/my-paths/new">Make your own path</Link></div>
        {paths.length > 0 ? <div className="path-grid">{paths.map(path => <PathCard key={path.pathId} path={path} />)}</div> :
          <div className="empty-results"><Route size={30} aria-hidden="true" /><h3>New paths are taking shape</h3><p>Try another age or subject, or explore individual lessons while our editors prepare more paths.</p><Link href={catalogueHref({ ...noFilters, view: "paths" })} className="text-link">Clear filters</Link></div>}
      </> : <>
      <div className="results-heading"><h2 className="results-title">{filters.q ? "Lessons that match" : "A little something to explore"}</h2><span aria-live="polite">{results.total} {results.total === 1 ? "lesson" : "lessons"}</span></div>
      {results.lessons.length > 0 ? <>
        <div className="lesson-grid">{results.lessons.map(lesson => <LessonCard key={lesson.lessonId} lesson={lesson} />)}</div>
        {results.hasMore && <div className="show-more"><Link className="button button-secondary" href={catalogueHref(filters, { page: filters.page + 1 }, "")} scroll={false}>Show more lessons</Link><p className="field-help">Showing {results.lessons.length} of {results.total}.</p></div>}
      </> : nothingPublished && !hasFilters(filters) ?
        <div className="empty-results"><BookOpen size={30} aria-hidden="true" /><h3>New lessons are on their way</h3><p>Our editors are reviewing the first lessons now. Every lesson is checked before it appears here.</p><Link href="/help" className="text-link">How Entrello works</Link></div> :
        <div className="empty-results"><Search size={30} aria-hidden="true" /><h3>No lessons match just yet</h3>
          {results.suggestions.length > 0 ? <><p>These choices have lessons waiting:</p><ul className="suggestion-list">{results.suggestions.map(item => <li key={item.href}><Link href={item.href} className="chip">{item.label} <span className="chip-count">{item.count}</span></Link></li>)}</ul></> : <p>Try a different age, subject or word.</p>}
          <Link href="/explore#lessons" className="text-link">Clear filters</Link></div>}
      </>}
    </section>
    <section className="container together-section" aria-labelledby="together-title">
      <div className="together-symbol"><BookOpen size={42} strokeWidth={1.5} aria-hidden="true" /></div>
      <div><h2 id="together-title">A little time together goes a long way.</h2><p>You bring the curiosity. We&apos;ll help you find a place to start. No teaching experience needed.</p></div>
      <Link href="/help" className="button button-secondary">How it works</Link>
    </section>
  </>;
}
