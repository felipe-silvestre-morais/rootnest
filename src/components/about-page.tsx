import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookHeart, Check, Heart, Lightbulb, Printer, Route, ShieldCheck, Sprout } from "lucide-react";
import { HeroArt } from "@/components/learning-art";
import { MissionArt, PhoneDownArt, VisionArt } from "@/components/about-art";
import styles from "./about-page.module.css";

const beliefs = [
  { title: "Parents are a child’s first teachers.", text: "You know your child better than anyone. No school, app or expert can take the place of a parent who sits down beside them." },
  { title: "Time together is the lesson.", text: "The activity is only the beginning. The conversation, the laughter and the memory are what children carry with them." },
  { title: "Everything is worth learning.", text: "Life itself is the curriculum: how the world works, where we come from, and how we care for one another." },
  { title: "We help. We never replace.", text: "Rootnest brings the ideas, the materials and a little confidence. The teaching, and the love, are yours." },
];

const helps = [
  { icon: Printer, title: "Lessons that bring you to the table", text: "Every lesson prints on A4, so the screen can go away and the learning happens on paper, with your hands and theirs." },
  { icon: Lightbulb, title: "Guidance for you, the parent", text: "Conversation starters, answers and simple tips come with each lesson. No teaching experience needed." },
  { icon: ShieldCheck, title: "Reviewed by an editor", text: "A Rootnest editor checks each lesson before it reaches Explore, so you can start with confidence." },
  { icon: Route, title: "Learning paths and a gentle plan", text: "Follow lessons in a thoughtful order, and make room for them in your week with My Plan." },
  { icon: Heart, title: "A calm, private place", text: "No adverts, no tracking, no endless feed to scroll. Just good things to learn together." },
];

export function AboutPage() {
  return <div className={styles.about}>
    <section className={`container ${styles.hero}`} aria-labelledby="about-title">
      <div className={styles.heroCopy}>
        <p className={styles.kicker}><Sprout size={20} aria-hidden="true" /> About Rootnest</p>
        <h1 id="about-title">We’re here for the time you spend <span className={styles.highlight}>together</span>.</h1>
        <p className={styles.lead}>Rootnest exists to promote, support and make possible one of the most precious relationships there is: the one between parents and their children.</p>
        <p className={styles.leadSmall}>Everything we make is meant to bring you closer, side by side, discovering the world one small lesson at a time.</p>
        <div className={styles.heroActions}><a href="#mission" className="button button-primary">Our mission and vision <ArrowRight size={18} aria-hidden="true" /></a><Link href="/explore" className={styles.quietLink}>Explore the lessons</Link></div>
      </div>
      <div className={styles.heroVisual}>
        <svg className={styles.sunDoodle} viewBox="0 0 100 100" fill="none" aria-hidden="true"><circle cx="50" cy="50" r="22" fill="#ffe596" /><path d="m50 8 1 10m28 2-7 9m20 20-11 1M77 79l-7-8M50 91l-1-10M20 79l9-8M8 50l11-1m2-28 8 8" stroke="#ca8c55" strokeWidth="3" strokeLinecap="round" /></svg>
        <div className={styles.heroPhoto}><Image src="/images/landing/learning-together.webp" alt="A mother and daughter sharing a delighted smile as they plant a little seedling together" fill sizes="(max-width: 760px) 92vw, 46vw" preload /></div>
        <div className={styles.rootsNote}><span className={styles.noteIcon}><Sprout size={22} aria-hidden="true" /></span><span>Our roots, in four words<strong>Parents teach. We help.</strong></span></div>
      </div>
    </section>

    <div className={styles.band}><ul className={`container ${styles.bandList}`}>
      <li><Heart aria-hidden="true" /> Parents and children, closer</li>
      <li><Printer aria-hidden="true" /> Less screen time. More together time.</li>
      <li><BookHeart aria-hidden="true" /> Learning about life, about everything</li>
    </ul></div>

    <section id="why" className={`container ${styles.why}`} aria-labelledby="why-title">
      <div className={styles.whyCopy}>
        <p className={styles.label}>Why we exist</p>
        <h2 id="why-title">Screens are everywhere. Time together is precious.</h2>
        <p>Modern life is full of clever technology, and much of it is wonderful. But it can quietly pull a family apart: each of us on our own screen, in our own corner. Little by little, it can take away the time parents have with their children, and even the sense that teaching them is ours to do.</p>
        <p>Rootnest was started to gently push the other way. We want to encourage every parent to put the busy world down for a while and spend real time with their little ones: talking, wondering, making things and finding answers together.</p>
      </div>
      <figure className={styles.whyArt}><PhoneDownArt /><figcaption>Phone down. Pages open. Something starts to grow.</figcaption></figure>
    </section>

    <section id="mission" className={`container ${styles.purpose}`} aria-labelledby="purpose-title">
      <div className={styles.sectionIntro}><p className={styles.label}>What guides us</p><h2 id="purpose-title">Our mission and our vision</h2></div>
      <div className={styles.purposeGrid}>
        <article className={styles.missionCard} aria-labelledby="mission-title">
          <div className={styles.purposeArt}><MissionArt /></div>
          <h3 id="mission-title" className={styles.purposeLabel}>Our mission</h3>
          <p className={styles.purposeStatement}>To offer, encourage and make it easy for parents to teach their children about life, about everything.</p>
          <p>From volcanoes to kindness, fractions to faraway places, we create hands-on lessons that any parent can lead, with guidance alongside every one, so you never have to start from nothing.</p>
        </article>
        <article className={styles.visionCard} aria-labelledby="vision-title">
          <div className={styles.purposeArt}><VisionArt /></div>
          <h3 id="vision-title" className={styles.purposeLabel}>Our vision</h3>
          <p className={styles.purposeStatement}>Every child learning about the world from the people who love them most.</p>
          <p>We picture homes where learning is simply part of family life: where parents feel confident to teach, children grow roots that hold them steady, and time together matters more than time on a screen.</p>
        </article>
      </div>
    </section>

    <section id="beliefs" className={styles.beliefs} aria-labelledby="beliefs-title"><div className="container">
      <p className={styles.label}>What we believe</p>
      <h2 id="beliefs-title" className={styles.statement}>We are proud, and very sure, that teaching and raising children is the parents’ calling. <span>We exist to help you do it.</span></h2>
      <ol className={styles.beliefList}>{beliefs.map((belief, index) => <li key={belief.title}><span className={styles.beliefNumber} aria-hidden="true">{index + 1}</span><h3>{belief.title}</h3><p>{belief.text}</p></li>)}</ol>
    </div></section>

    <section id="how-we-help" className={`container ${styles.helps}`} aria-labelledby="helps-title">
      <div className={styles.helpPhotos}>
        <div className={styles.helpPhoto}><Image src="/images/landing/volcano-reading.webp" alt="A girl leaning over a printed, colourful volcano lesson page on the kitchen table" fill sizes="(max-width: 760px) 30vw, 22vw" /></div>
        <div className={styles.helpPhoto}><Image src="/images/landing/volcano-building.webp" alt="A father and two daughters shaping a playdough volcano with red and orange lava on a tray" fill sizes="(max-width: 760px) 30vw, 22vw" /></div>
        <div className={styles.helpPhoto}><Image src="/images/landing/volcano-eruption.webp" alt="Two girls laughing with delight as their model volcano erupts with orange foam" fill sizes="(max-width: 760px) 30vw, 22vw" /></div>
      </div>
      <div>
        <p className={styles.label}>How Rootnest helps</p>
        <h2 id="helps-title">Everything you need to teach, so you can simply be there.</h2>
        <ul className={styles.helpList}>{helps.map(item => <li key={item.title}><span aria-hidden="true"><item.icon size={21} /></span><div><h3>{item.title}</h3><p>{item.text}</p></div></li>)}</ul>
        <p className={styles.helpMore}>Curious how it all works? <Link href="/help" className={styles.textLink}>Read the how-to guide <ArrowRight size={15} aria-hidden="true" /></Link></p>
      </div>
    </section>

    <section className={`container ${styles.closing}`} aria-labelledby="closing-title">
      <div>
        <p>A little time today. Roots for a lifetime.</p>
        <h2 id="closing-title">Their next discovery starts with you.</h2>
        <Link href="/explore" className={`button ${styles.closingButton}`}>Explore the lessons <ArrowRight size={18} aria-hidden="true" /></Link>
        <span className={styles.closingReassurance}><Check size={15} aria-hidden="true" /> Browse freely. No account needed to look around.</span>
      </div>
      <div className={styles.closingArt}><HeroArt /></div>
    </section>
  </div>;
}
