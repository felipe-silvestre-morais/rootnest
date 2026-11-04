import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, Check, Heart, Leaf, Printer, ShieldCheck, Sparkles, Sprout } from "lucide-react";
import { HeroArt, LearningArt } from "@/components/learning-art";
import { LessonCard, type CardLesson } from "@/components/lesson-card";
import { PathCard } from "@/components/paths/path-card";
import type { PathView } from "@/server/paths/service";
import { LandingJourney } from "@/components/landing-journey";
import styles from "./landing-page.module.css";

const onThePage = [
  { title: "Guidance for you", text: "What to say, what to ask and the answers, so you can lead with confidence." },
  { title: "Something to do", text: "Hands-on pages to colour, count, cut, build and talk about." },
  { title: "Room to wonder", text: "Space for their own ideas, drawings and the questions that come next." },
];
const subjects = [{ label: "Maths", id: "maths", symbol: "123" }, { label: "Science", id: "science", symbol: "✳" }, { label: "Geography", id: "geography", symbol: "◎" }, { label: "Art", id: "art", symbol: "✎" }, { label: "History", id: "history", symbol: "⌛" }, { label: "Music", id: "music", symbol: "♫" }];

const questions = [
  { question: "Do I need teaching experience?", answer: "No. Each lesson includes guidance to help you get started, with answers and conversation prompts where relevant. You bring your knowledge of your child. We help with a place to begin." },
  { question: "What ages is Rootnest for?", answer: "Our lessons are designed for children aged 3–13. Filter by age and interest to find a starting point. Age ranges are a guide, so choose what feels right for the child in front of you." },
  { question: "How do the printable lessons work?", answer: "Explore a lesson, look through its preview, then download the PDF and print on A4 paper. You can see the suggested time and materials before you start. Teaching guidance stays with you while your child explores the activity." },
  { question: "Can I use Rootnest in my classroom?", answer: "Teachers can explore the same reviewed lessons and printable activities, choosing what fits their learners. Use the age, subject, activity type and time filters to find an activity to support what you’re teaching." },
  { question: "Do I need an account to explore?", answer: "You can browse lessons and see previews before joining. Create an account when you’re ready to save lessons and learning paths in My Library." },
];

// Real cards from Explore show what parents will find; the page still reads well when nothing is published yet.
export function LandingPage({ lessons = [], path = null }: { lessons?: CardLesson[]; path?: PathView | null }) {
  return <div className={styles.landing}>
    <section className={`container ${styles.hero}`} aria-labelledby="welcome-title">
      <div className={styles.heroCopy}>
        <p className={styles.welcome}><Sprout size={20} aria-hidden="true" /> Learning starts together</p>
        <h1 id="welcome-title">Their next big discovery starts with you.</h1>
        <p className={styles.heroDescription}>That little “why?” is an invitation. Turn it into something wonderful with thoughtful, hands-on lessons for curious minds aged 3–13.</p>
        <div className={styles.heroActions}><Link href="/explore" className="button button-primary">Find your first lesson <ArrowRight size={18} aria-hidden="true" /></Link><a href="#how-it-works" className={styles.quietLink}>See how it works</a></div>
        <p className={styles.reassurance}><Heart size={15} aria-hidden="true" /> No teaching experience needed. Just a little time together.</p>
      </div>
      <div className={styles.heroVisual}>
        <svg className={styles.sunDoodle} viewBox="0 0 100 100" fill="none" aria-hidden="true"><circle cx="50" cy="50" r="22" fill="#ffe596" /><path d="m50 8 1 10m28 2-7 9m20 20-11 1M77 79l-7-8M50 91l-1-10M20 79l9-8M8 50l11-1m2-28 8 8" stroke="#ca8c55" strokeWidth="3" strokeLinecap="round" /></svg>
        <div className={styles.heroPhoto}><Image src="/images/landing/learning-together.webp" alt="A mother and daughter sharing a delighted smile as they plant a little seedling together" fill sizes="(max-width: 760px) 92vw, 48vw" preload /></div>
        <div className={styles.memoryNote}><span className={styles.noteHeart}><Heart size={23} aria-hidden="true" /></span><span>The best part?<strong>You get to be there.</strong></span></div>
        <span className={styles.photoCaption}>Small discoveries. Memories that stay.</span>
      </div>
    </section>

    <div className={styles.promiseBand}><div className={`container ${styles.promises}`}><p><Sprout aria-hidden="true" /> Curious minds, ages 3–13</p><p><Printer aria-hidden="true" /> Less screen time. More doing.</p><p><ShieldCheck aria-hidden="true" /> Every lesson reviewed by an editor</p></div></div>

    {lessons.length > 0 && <section className={styles.peek} aria-labelledby="peek-title"><div className="container">
      <div className={styles.peekHeading}><div><p className={styles.sectionLabel}>A peek inside Explore</p><h2 id="peek-title">Real lessons, ready for<br />this afternoon.</h2></div><p>Every card opens to show its pages first. Find one you love, print it, and the rest is time together.</p></div>
      <div className={styles.peekCards}>{lessons.map(lesson => <div key={lesson.lessonId} className={styles.peekCard}><LessonCard lesson={lesson} /></div>)}</div>
      {path && <div className={styles.peekPath}><div className={styles.peekPathCopy}><p className={styles.sectionLabel}>Or follow a learning path</p><h3>Lessons in a gentle order, one step at a time.</h3><p>A path puts lessons in a thoughtful order towards one goal, so you always know what comes next.</p><Link href="/paths" className={styles.textLink}>See the learning paths <ArrowRight size={17} aria-hidden="true" /></Link></div><div className={styles.peekPathCard}><PathCard path={path} /></div></div>}
      <div className={styles.peekMore}><Link href="/explore" className="button button-primary">Explore every lesson <ArrowRight size={18} aria-hidden="true" /></Link></div>
    </div></section>}

    <section id="why-rootnest" className={`container ${styles.why}`} aria-labelledby="why-title">
      <div className={styles.whyHeading}><span className={styles.handdrawnFlower} aria-hidden="true">✳</span><h2 id="why-title">They’re growing a little every day.<br />Grow closer along the way.</h2></div>
      <div className={styles.whyCopy}><p>You want to be part of the way they see the world. The questions, the experiments, the proud little smile when something finally clicks.</p><p>Rootnest exists to make those moments easier to start. We bring thoughtful lessons and a little guidance. You bring the encouragement, the high-fives, and the connection that makes learning mean more.</p><a href="#how-it-works" className={styles.textLink}>A little guidance. A world of possibility. <ArrowRight size={17} aria-hidden="true" /></a></div>
    </section>

    <section id="how-it-works" className={`container ${styles.journeySection}`} aria-labelledby="journey-title"><div className={styles.sectionIntro}><p className={styles.sectionLabel}>How Rootnest works</p><h2 id="journey-title">From “why?” to “we did it!”<br />in four small steps.</h2></div><LandingJourney /></section>

    <section className={`container ${styles.how}`} aria-labelledby="how-title">
      <div className={styles.howIntro}><p className={styles.sectionLabel}>What’s on the page</p><h2 id="how-title">A little guidance.<br />A world of possibility.</h2><ul className={styles.steps}>{onThePage.map((step, index) => <li key={step.title}><span className={styles.stepNumber}>{["✎", "✂", "✦"][index]}</span><div><h3>{step.title}</h3><p>{step.text}</p></div></li>)}</ul><Link href="/explore" className={styles.textLink}>Let’s find their next “aha!” <ArrowRight size={18} aria-hidden="true" /></Link></div>
      <div className={styles.lessonScene} aria-label="An example of a printable shape activity">
        <span className={styles.sceneSpark} aria-hidden="true">✦</span>
        <div className={styles.lessonPaper}><div className={styles.paperTop}><span><BookOpen size={16} aria-hidden="true" /> rootnest.</span><span>Let’s explore maths</span></div><p className={styles.paperLabel}>A little shape hunt</p><p className={styles.paperDescription}>Big discoveries are hiding in everyday things.</p><LearningArt theme="shapes" /><div className={styles.paperPrompt}><span>1</span><p>Can you find a circle in the room?</p></div><div className={styles.paperPrompt}><span>2</span><p>Draw something with three sides.</p></div><div className={styles.drawingSpace}><span aria-hidden="true">△</span><p>A little room for a big idea.</p></div><p className={styles.paperFooter}>Look closely. Try something. Make it yours.</p></div>
        <div className={styles.readyNote}><Printer size={19} aria-hidden="true" /><span>Print a little.<strong>Discover a lot.</strong></span></div>
        <p className={styles.exampleCaption}>An illustrative activity. A real invitation to explore.</p>
      </div>
    </section>

    <section className={`container ${styles.subjectSection}`} aria-labelledby="subject-title"><h2 id="subject-title">One question can open a whole new world.</h2><div className={styles.subjectLinks}>{subjects.map(subject => <Link key={subject.id} href={`/explore?subject=${subject.id}`}><span aria-hidden="true">{subject.symbol}</span>{subject.label}</Link>)}</div></section>

    <section className={`container ${styles.audiences}`} aria-labelledby="audience-title">
      <div className={styles.sectionIntro}><p className={styles.sectionLabel}>Different places. The same wonder.</p><h2 id="audience-title">Wherever you learn,<br />make it a moment together.</h2></div>
      <div className={styles.audienceGrid}>
        <article className={styles.homeCard}><div className={styles.homeIllustration}><HeroArt /></div><div className={styles.audienceCopy}><p className={styles.sectionLabel}>For parents & carers</p><h3>At the kitchen table.<br />In their corner.</h3><p>A rainy afternoon. A question after school. A little weekend adventure. Make room for learning that fits your family, with you right there beside them.</p><Link href="/explore" className={styles.textLink}>Find something to share <ArrowRight size={17} aria-hidden="true" /></Link></div></article>
        <article id="for-teachers" className={styles.teacherCard}><div className={styles.teacherPhoto}><Image src="/images/landing/classroom-discovery.webp" alt="A teacher listening as children explore colourful paper shapes around a classroom table" fill sizes="(max-width: 760px) 92vw, 44vw" /></div><div className={styles.audienceCopy}><p className={styles.sectionLabel}>For teachers & educators</p><h3>A fresh spark.<br />For every curious mind.</h3><p>Bring a new angle to a familiar topic. Find reviewed, printable activities by age, subject, or time, and give your learners something to get their hands and minds into.</p><Link href="/explore" className={styles.textLink}>Explore classroom inspiration <ArrowRight size={17} aria-hidden="true" /></Link></div></article>
      </div>
    </section>

    <section className={styles.voicesSection} aria-labelledby="voices-title"><div className="container"><div className={styles.voicesHeading}><div><p className={styles.sectionLabel}>More than a finished worksheet</p><h2 id="voices-title">The little moments<br />that mean everything.</h2></div><p>The kind of connection we’re here to help you make.</p></div><div className={styles.voices}>
      <figure><span className={styles.quoteMark} aria-hidden="true">“</span><blockquote>We started with a little activity. We ended up talking for an hour. That was the part I wanted to keep.</blockquote><figcaption><span className={styles.voiceAvatar} aria-hidden="true"><Heart size={20} /></span><span>A moment of connection<small>Illustrative parent story</small></span></figcaption></figure>
      <figure><span className={styles.quoteMark} aria-hidden="true">“</span><blockquote>When she said, “Look, I did it myself!” I was so glad I’d put everything down and sat beside her.</blockquote><figcaption><span className={styles.voiceAvatar} aria-hidden="true"><Sparkles size={20} /></span><span>A little more confidence<small>Illustrative parent story</small></span></figcaption></figure>
      <figure><span className={styles.quoteMark} aria-hidden="true">“</span><blockquote>I don’t always know the answer. But finding it out together? That’s becoming my favourite part.</blockquote><figcaption><span className={styles.voiceAvatar} aria-hidden="true"><Leaf size={20} /></span><span>Room to grow together<small>Illustrative parent story</small></span></figcaption></figure>
    </div><p className={styles.testimonialDisclosure}>Illustrative parent perspectives, not collected customer reviews.</p></div></section>

    <section className={`container ${styles.faq}`} aria-labelledby="questions-title"><div><p className={styles.sectionLabel}>A few things you might be wondering</p><h2 id="questions-title">Every good adventure<br />starts with a question.</h2><p>Still curious? <Link href="/help" className={styles.textLink}>Visit our how-to guide <ArrowRight size={15} aria-hidden="true" /></Link></p></div><div className={styles.questions}>{questions.map(item => <details key={item.question}><summary>{item.question}<span aria-hidden="true">+</span></summary><p>{item.answer}</p></details>)}</div></section>

    <section className={`container ${styles.closing}`} aria-labelledby="closing-title"><div><p>A little time today. Something they’ll carry with them.</p><h2 id="closing-title">You bring the love.<br />Let’s find the next discovery.</h2><Link href="/explore" className={`button ${styles.closingButton}`}>Explore the lessons <ArrowRight size={18} aria-hidden="true" /></Link><span className={styles.closingReassurance}><Check size={15} aria-hidden="true" /> Browse first. Find your spark. Start together.</span></div><div className={styles.closingArt}><LearningArt theme="world" /><span>Oh, the places you’ll go together.</span></div></section>
  </div>;
}
