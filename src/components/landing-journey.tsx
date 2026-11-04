"use client";
import { useEffect, useState } from "react";
import { CalendarDays, Check, Heart, PartyPopper, Search } from "lucide-react";
import styles from "./landing-page.module.css";

const steps = [
  { title: "Find a spark", text: "Pick an age and an interest. Every lesson shows its pages before you print.", icon: Search },
  { title: "Save it for later", text: "Keep lessons and learning paths in My Library, ready when the moment comes.", icon: Heart },
  { title: "Make a gentle plan", text: "Put a lesson on a day that suits your week. Move it whenever life happens.", icon: CalendarDays },
  { title: "Do it together", text: "Print, sit side by side and mark it done. A memory, not a test.", icon: PartyPopper },
];
// Four small scenes play in turn; choosing a step stops the tour so it stays where the parent is looking.
export function LandingJourney() {
  const [active, setActive] = useState(0), [touring, setTouring] = useState(true);
  useEffect(() => {
    if (!touring || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => setActive(step => (step + 1) % steps.length), 4200);
    return () => clearTimeout(timer);
  }, [active, touring]);
  return <div className={styles.journey}>
    <ol className={styles.journeySteps}>{steps.map((step, index) => { const Icon = step.icon; return <li key={step.title}>
      <button type="button" aria-pressed={active === index} className={active === index ? styles.journeyActive : undefined} onClick={() => { setActive(index); setTouring(false); }}>
        <span className={styles.journeyIcon}><Icon size={20} aria-hidden="true" /></span><span><strong>{index + 1}. {step.title}</strong><small>{step.text}</small></span>
        {active === index && touring && <span className={styles.journeyTimer} aria-hidden="true" />}
      </button></li>; })}</ol>
    <div className={styles.stage} aria-hidden="true" data-step={active}>
      <Scene key={active} step={active} />
    </div>
    <p className="sr-only" aria-live="polite">Step {active + 1} of 4: {steps[active].title}</p>
  </div>;
}
function Scene({ step }: { step: number }) {
  if (step === 0) return <div className={`${styles.scene} ${styles.sceneFind}`}>
    <div className={styles.miniSearch}><Search size={16} /><span className={styles.typing}>volcanoes for a 7 year old</span></div>
    <div className={styles.miniCards}>{["#ffd9c7", "#d9ecff", "#e2f3d8"].map((colour, i) => <div key={colour} className={styles.miniCard} style={{ background: colour, animationDelay: `${0.9 + i * 0.18}s` }}><span /><i /><i /></div>)}</div>
  </div>;
  if (step === 1) return <div className={`${styles.scene} ${styles.sceneSave}`}>
    <div className={styles.saveCard}><span className={styles.saveArt} /><i /><i /><span className={styles.saveHeart}><Heart size={22} /></span></div>
    <div className={styles.shelf}><span>My Library</span><div className={styles.shelfBooks}><b /><b /><b className={styles.shelfNew} /></div></div>
  </div>;
  if (step === 2) return <div className={`${styles.scene} ${styles.scenePlan}`}>
    <div className={styles.week}>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => <div key={day} className={day === "Sat" ? styles.weekPick : undefined}><span>{day}</span>{day === "Sat" && <b className={styles.planChip}>Shape hunt<small>20 min</small></b>}</div>)}</div>
    <p className={styles.planNote}>Saturday morning, after pancakes.</p>
  </div>;
  return <div className={`${styles.scene} ${styles.sceneDone}`}>
    <div className={styles.doneSheet}><span className={styles.doneArt} /><i /><i /><i /></div>
    <span className={styles.doneTick}><Check size={34} strokeWidth={3} /></span>
    <p className={styles.doneWords}>Done together!</p>
    {Array.from({ length: 14 }, (_, i) => <span key={i} className={styles.confetti} style={{ "--i": i } as React.CSSProperties} />)}
  </div>;
}
