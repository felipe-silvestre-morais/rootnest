import { ButtonLink, Button } from "@/components/ui/button";
import { LessonCard } from "@/components/lesson-card";
import { lessonExamples } from "@/features/discovery/examples";
import { noFilters } from "@/features/catalogue/filters";
import { DiscoveryChoices } from "@/components/discovery-choices";
export const metadata = { title: "Design reference" };
export default function DesignSystemPage() {
  return <article className="container design-page"><span className="section-kicker">Rootnest design reference</span><h1>Room for curiosity.</h1><p className="lead">The reusable visual foundation for a calm, welcoming parent experience.</p>
    <section><h2>Colour with a purpose</h2><div className="swatches">{["Cloud", "Discovery blue", "Peach", "Sunshine", "Lavender", "Slate"].map((name, i) => <div key={name}><span className={`swatch swatch-${i}`} /><strong>{name}</strong></div>)}</div></section>
    <section><h2>Clear next steps</h2><div className="button-row"><ButtonLink href="/explore">Explore lessons</ButtonLink><ButtonLink href="/help" variant="secondary">How it works</ButtonLink><Button disabled>Unavailable action</Button></div></section>
    <section><h2>Visible choices, one tap away</h2><DiscoveryChoices filters={{ ...noFilters, age: 5, subject: "maths" }} subjects={["Maths", "Geography", "Science", "Art"].map(name => ({ id: name.toLowerCase(), name, lessons: 2, topics: [{ slug: "first-discoveries", title: "First discoveries", lessons: 2 }] }))} /></section>
    <section><h2>Thoughtful resource cards</h2><div className="lesson-grid">{lessonExamples.filter(l => ["shapes", "world", "fractions"].includes(l.theme)).map(lesson => <LessonCard key={lesson.slug} preview={false} lesson={{ lessonId: "00000000-0000-4000-8000-000000000000", revisionId: "", title: lesson.title, description: lesson.description, ageMin: lesson.ageMin, ageMax: lesson.ageMax, minutes: lesson.minutes, activityType: "hands-on", subject: lesson.subject, pages: lesson.pages }} />)}</div></section>
    <section><h2>Helpful state treatments</h2><div className="state-examples"><div className="availability-note"><strong>Nothing saved yet</strong><p>Explore a lesson to find a place to start.</p></div><div className="state-error"><strong>This page couldn&apos;t load</strong><p>Try again, or return to Explore.</p></div><div className="state-success"><strong>Ready for your next step</strong><p>Keep confirmation brief and explain what happens next.</p></div></div></section>
  </article>;
}
