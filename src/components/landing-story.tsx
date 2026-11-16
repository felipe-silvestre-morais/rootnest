/* eslint-disable @next/next/no-img-element -- Lesson previews and path covers are served by authorised routes. */
import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock, FileText, Flag, Heart, MessagesSquare, PartyPopper, Printer, Route, ShieldCheck, Sparkles, Users } from "lucide-react";
import type { PathView } from "@/server/paths/service";
import { pathCoverSrc, pathHref } from "@/components/paths/path-card";
import { splitAnswer } from "@/features/catalogue/answers";
import styles from "./landing-page.module.css";

export type ShowcaseLesson = { revisionId: string; href: string; title: string; description: string; subject: string; ageMin: number; ageMax: number; minutes: number; pages: number; guidance: string; answers: string[] };

// The lesson's own guidance, so each step of the story quotes what the parent guide really says.
function guideParts(guidance: string) {
  const parts = guidance.split(/\n\s*\n+/).map(part => part.trim()).filter(Boolean), find = (pattern: RegExp) => parts.find(part => pattern.test(part));
  return { reading: parts[0] ?? "", needs: find(/^you need/i), safety: find(/^safety/i), testing: find(/one thing at a time/i) };
}
const firstSentence = (text: string) => text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? text;

// A real lesson as one afternoon: printed and read together, built side by side, then the big moment.
export function LessonStory({ lesson }: { lesson: ShowcaseLesson | null }) {
  const guide = guideParts(lesson?.guidance ?? "");
  const steps = [
    { photo: "/images/landing/volcano-reading.webp", alt: "A girl leaning over a printed, colourful volcano lesson page on the kitchen table", icon: Printer, title: "Print it. Wonder together.", text: "One page full of pictures: what a volcano is, its parts, how it erupts.", note: guide.reading || "Read page 1 together and talk about the pictures." },
    { photo: "/images/landing/volcano-building.webp", alt: "A father and two daughters shaping a playdough volcano with red and orange lava on a tray", icon: Users, title: "Build it side by side.", text: "Page 2 turns the ideas into something your hands can make.", note: guide.needs ?? "You need: playdough, a small bottle, baking soda and vinegar." },
    { photo: "/images/landing/volcano-eruption.webp", alt: "Two girls laughing with delight as their model volcano erupts with orange foam", icon: PartyPopper, title: "Then… it erupts!", text: "The laugh, the goggles, the “again!” That’s the memory.", note: guide.testing ? firstSentence(guide.testing) : "Change one thing at a time, like a real scientist." },
  ];
  return <section id="a-real-lesson" className={styles.story} aria-labelledby="story-title"><div className="container">
    <div className={styles.storyIntro}><p className={styles.sectionLabel}>What is a Entrello lesson?</p><h2 id="story-title">One printed page.<br />One afternoon together.</h2><p>A Entrello lesson is a page your child explores and a short guide for you. Here is a real one, from the printer to the big eruption.</p></div>
    <ol className={styles.storySteps}>{steps.map((step, index) => { const Icon = step.icon; return <li key={step.title}>
      <div className={styles.storyPhoto}><Image src={step.photo} alt={step.alt} fill sizes="(max-width: 760px) 92vw, 32vw" /><span className={styles.storyNumber} aria-hidden="true">{index + 1}</span></div>
      <h3><Icon size={20} aria-hidden="true" />{step.title}</h3><p>{step.text}</p>
      <p className={styles.storyNote}><span><BookOpen size={14} aria-hidden="true" /> From the parent guide</span>{step.note}</p>
    </li>; })}</ol>
    {lesson && <LessonFeature lesson={lesson} />}
  </div></section>;
}

// The lesson behind the photos, shown bigger than an Explore card: both pages, and what comes with them.
function LessonFeature({ lesson }: { lesson: ShowcaseLesson }) {
  const pages = Array.from({ length: Math.min(lesson.pages, 2) }, (_, index) => index + 1);
  return <article className={styles.lessonFeature}>
    <div className={styles.featurePages} aria-hidden="true">{pages.map(page => <img key={page} src={`/api/lessons/${lesson.revisionId}/preview?page=${page}`} alt="" loading="lazy" decoding="async" width={794} height={1123} />)}</div>
    <div className={styles.featureCopy}>
      <p className={styles.featureKind}><Sparkles size={16} aria-hidden="true" /> The lesson in these photos</p>
      <h3><Link href={lesson.href}>{lesson.title}</Link></h3>
      <p>{lesson.description}</p>
      <ul className={styles.featureFacts}><li>{lesson.subject}</li><li>Ages {lesson.ageMin}–{lesson.ageMax}</li><li><Clock size={14} aria-hidden="true" />About {lesson.minutes} min</li><li><FileText size={14} aria-hidden="true" />{lesson.pages} A4 {lesson.pages === 1 ? "page" : "pages"}</li></ul>
      <p className={styles.featureIncludes}><BookOpen size={16} aria-hidden="true" /> Parent guide, answers and discussion questions included</p>
      <Link href={lesson.href} className="button button-primary">See this lesson <ArrowRight size={18} aria-hidden="true" /></Link>
    </div>
  </article>;
}

// The parent guide, quoted from the same lesson: how to run it, how to keep it safe and what to ask, with answers kept for the parent.
export function ParentGuide({ lesson }: { lesson: ShowcaseLesson | null }) {
  const guide = guideParts(lesson?.guidance ?? ""), questions = (lesson?.answers ?? []).map(splitAnswer).filter(item => item.question).slice(0, 3);
  return <section className={`container ${styles.guide}`} aria-labelledby="guide-title">
    <div className={styles.guideCopy}><p className={styles.sectionLabel}>You don’t need to be the expert</p><h2 id="guide-title">The guide gives you the words.<br />You give them the time.</h2>
      <ul className={styles.guidePoints}>
        <li><span><MessagesSquare size={20} aria-hidden="true" /></span><div><h3>What to say and ask</h3><p>Questions that start a real conversation, not a quiz.</p></div></li>
        <li><span><Heart size={20} aria-hidden="true" /></span><div><h3>The answers, just for you</h3><p>The child’s pages and your guide print separately.</p></div></li>
        <li><span><ShieldCheck size={20} aria-hidden="true" /></span><div><h3>Checked by an editor</h3><p>Every lesson is reviewed before families see it.</p></div></li>
      </ul></div>
    <div className={styles.guidePaper}>
      <p className={styles.guidePaperTop}><span><BookOpen size={16} aria-hidden="true" /> Parent guide</span><span>{lesson?.title.split("!")[0] ?? "Volcanoes"}</span></p>
      {guide.reading && <div className={styles.guideBlock}><h3>How to teach it</h3><p>{guide.reading}</p></div>}
      {guide.safety && <div className={`${styles.guideBlock} ${styles.guideSafety}`}><h3><ShieldCheck size={16} aria-hidden="true" /> Keep it safe</h3><p>{guide.safety.replace(/^safety:\s*(.)/i, (_, first: string) => first.toUpperCase())}</p></div>}
      {questions.length > 0 && <div className={styles.guideBlock}><h3><MessagesSquare size={16} aria-hidden="true" /> Ask together</h3>
        <div className={styles.guideQuestions}>{questions.map(item => <details key={item.question}><summary>{item.question}<span>See the answer</span></summary><p>{item.answer}</p></details>)}</div></div>}
    </div>
  </section>;
}

// A real learning path on a small version of the path page's road: one stop per lesson, from “Start here!” to “You did it!”.
export function PathStory({ path }: { path: PathView | null }) {
  if (!path) return null;
  const items = path.items, href = pathHref(path.title, path.pathId), n = items.length;
  const points = items.map((_, index) => ({ x: (index + .5) / n * 100, y: index % 2 ? 72 : 28 })), d = points.map((point, index) => {
    if (!index) return `M0 50 C${point.x / 2} 50 ${point.x / 2} ${point.y} ${point.x} ${point.y}`;
    const from = points[index - 1], mid = (from.x + point.x) / 2; return `C${mid} ${from.y} ${mid} ${point.y} ${point.x} ${point.y}`;
  }).join(" ") + (n ? ` C${(points[n - 1].x + 100) / 2} ${points[n - 1].y} ${(points[n - 1].x + 100) / 2} 50 100 50` : "");
  return <section className={styles.pathStory} aria-labelledby="path-story-title"><div className="container">
    <div className={styles.pathStoryTop}>
      <div className={styles.pathStoryCopy}><p className={styles.sectionLabel}>What is a learning path?</p><h2 id="path-story-title">When one afternoon<br />isn’t enough.</h2>
        <p>A learning path puts lessons in order, so a big topic unfolds one afternoon at a time and you always know what comes next.</p>
        <p className={styles.pathGoal}><Flag size={18} aria-hidden="true" /><span><strong>Where this one leads</strong>{path.goal}</span></p></div>
      <Link href={href} className={styles.pathStoryCover}>
        {path.coverAssetId ? <img src={pathCoverSrc(path.revisionId, path.coverAssetId)} alt="" loading="lazy" decoding="async" width={640} height={427} /> : <span className={styles.pathStoryNoCover}><Route size={40} aria-hidden="true" /></span>}
        <span className={styles.pathStoryBadge}><Route size={16} aria-hidden="true" /> Learning path · {n} lessons</span>
        <span className={styles.pathStoryTitle}>{path.title}<ArrowRight size={20} aria-hidden="true" /></span>
      </Link>
    </div>
    <div className={styles.road} style={{ "--stops": n } as CSSProperties}>
      <p className={`${styles.roadSign} ${styles.roadStart}`}><Flag size={17} aria-hidden="true" />Start here!</p>
      <svg className={styles.roadLine} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className={styles.roadBase} d={d} /><path className={styles.roadDash} d={d} /></svg>
      <ol aria-label={`The ${n} lessons of ${path.title}, in order`}>{items.map((item, index) => <li key={item.revisionId} className={index % 2 ? styles.roadLow : styles.roadHigh}>
        <span className={`${styles.roadStone} ${styles[`tone${index % 4}`]}`} aria-hidden="true">{index + 1}</span>
        <img src={`/api/lessons/${item.revisionId}/preview?page=1&size=card`} alt="" loading="lazy" decoding="async" width={794} height={1123} />
        <span className={styles.roadTitle}><span className="sr-only">Lesson {index + 1}: </span>{item.title}</span>
      </li>)}</ol>
      <p className={`${styles.roadSign} ${styles.roadFinish}`}><PartyPopper size={17} aria-hidden="true" />You did it!</p>
    </div>
    <div className={styles.pathStoryMore}><Link href={href} className="button button-primary">Follow this path <ArrowRight size={18} aria-hidden="true" /></Link><Link href="/explore?view=paths" className={styles.textLink}>See every learning path <ArrowRight size={16} aria-hidden="true" /></Link></div>
  </div></section>;
}
