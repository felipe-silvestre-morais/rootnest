import Link from "next/link";
import { BookOpen, Heart, Search, ArrowRight } from "lucide-react";
import { HeroArt } from "@/components/learning-art";
import { LessonCard } from "@/components/lesson-card";
import { DiscoveryChoices } from "@/components/discovery-choices";
import { lessonTypes } from "@/features/authoring/document";
import { catalogueHref, difficulties, hasFilters, parseCatalogueFilters, timeBands, type CatalogueFilters } from "@/features/catalogue/filters";
import { catalogueSubjects, searchCatalogue } from "@/server/catalogue/service";
import { getPool } from "@/server/db/client";
import { headers } from "next/headers";
import { after } from "next/server";
import { recordFunnel } from "@/server/beta/funnel";

export const metadata = { title: "Explore", description: "Printable, parent-led lessons for children aged 3–13, reviewed by Rootnest editors.", alternates: { canonical: "/explore" } };
export const dynamic = "force-dynamic";

function describe(filters: CatalogueFilters, subjectName: string | undefined, topicName: string | undefined) {
  return [filters.q && `“${filters.q}”`, filters.age ? `age ${filters.age}` : "all ages", topicName ?? subjectName, filters.time && timeBands[filters.time].label.toLowerCase(),
    filters.type && lessonTypes[filters.type].toLowerCase(), filters.difficulty && difficulties[filters.difficulty].toLowerCase()].filter(Boolean).join(" · ");
}

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseCatalogueFilters(await searchParams), pool = getPool();
  const [subjects, results] = await Promise.all([catalogueSubjects(pool), searchCatalogue(pool, filters)]);
  const subject = subjects.find(item => item.id === filters.subject), topic = subject?.topics.find(item => item.slug === filters.topic);
  const nothingPublished = subjects.every(item => item.lessons === 0), request = await headers();
  // Daily totals only; the search words themselves are never stored.
  after(() => recordFunnel(pool, filters.q ? "search" : "explore_view", request));
  return <>
    <div className="container"><section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy"><p className="welcome-note">A little time. A lasting connection.</p>
        <h1 id="hero-title">Be part of their<br />“I did it!” moments.</h1>
        <p className="hero-description">You know your child best. We help you turn everyday curiosity into learning, with simple, hands-on lessons for ages 3–13. So you can teach them something new, and make a memory along the way.</p>
        <a href="#find-a-lesson" className="button button-primary">Find a lesson to share <ArrowRight size={18} aria-hidden="true" /></a>
        <p className="hero-footnote"><Heart size={15} aria-hidden="true" /> No teaching experience needed. Just you, together.</p>
      </div><HeroArt />
    </section></div>
    <section className="container discovery-section" id="find-a-lesson" aria-labelledby="discovery-title">
      <nav className="resource-tabs" aria-label="Explore resources"><Link href="/explore" aria-current="page">Lessons</Link><Link href="/paths">Learning paths</Link></nav>
      <div className="section-heading"><div><h2 id="discovery-title">Find their next “aha!”</h2><p>Start with their age. Follow what makes them curious.</p></div><span className="section-doodle" aria-hidden="true">✳</span></div>
      <DiscoveryChoices filters={filters} subjects={subjects} />
      <div className="results-heading" id="lessons"><h2 className="results-title">{filters.q ? "Lessons that match" : "A little something to explore"}</h2><span aria-live="polite">{results.total} {results.total === 1 ? "lesson" : "lessons"}</span></div>
      {hasFilters(filters) && <p className="filter-summary">Showing {describe(filters, subject?.name, topic?.title)}.</p>}
      {results.lessons.length > 0 ? <>
        <div className="lesson-grid">{results.lessons.map(lesson => <LessonCard key={lesson.lessonId} lesson={lesson} />)}</div>
        {results.hasMore && <div className="show-more"><Link className="button button-secondary" href={catalogueHref(filters, { page: filters.page + 1 }, "")} scroll={false}>Show more lessons</Link><p className="field-help">Showing {results.lessons.length} of {results.total}.</p></div>}
      </> : nothingPublished && !hasFilters(filters) ?
        <div className="empty-results"><BookOpen size={30} aria-hidden="true" /><h3>New lessons are on their way</h3><p>Our editors are reviewing the first lessons now. Every lesson is checked before it appears here.</p><Link href="/help" className="text-link">How Rootnest works</Link></div> :
        <div className="empty-results"><Search size={30} aria-hidden="true" /><h3>No lessons match just yet</h3>
          {results.suggestions.length > 0 ? <><p>These choices have lessons waiting:</p><ul className="suggestion-list">{results.suggestions.map(item => <li key={item.href}><Link href={item.href} className="chip">{item.label} <span className="chip-count">{item.count}</span></Link></li>)}</ul></> : <p>Try a different age, subject or word.</p>}
          <Link href="/explore#lessons" className="text-link">Clear filters</Link></div>}
    </section>
    <section className="container together-section" aria-labelledby="together-title">
      <div className="together-symbol"><BookOpen size={42} strokeWidth={1.5} aria-hidden="true" /></div>
      <div><h2 id="together-title">A little time together goes a long way.</h2><p>You bring the curiosity. We&apos;ll help you find a place to start. No teaching experience needed.</p></div>
      <Link href="/help" className="button button-secondary">How it works</Link>
    </section>
  </>;
}
