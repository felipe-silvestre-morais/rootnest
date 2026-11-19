/* eslint-disable @next/next/no-img-element -- Watermarked previews are served by the authorised render route. */
import type { ReactNode } from "react";
import Link from "next/link";
import { PremiumBadge } from "@/components/premium/premium-badge";
import { ArrowUpRight, Clock3, Files, Flame, Shapes, Sparkles, Star, Users } from "lucide-react";
import type { CardTag } from "@/features/catalogue/explore-order";
import { isFavourite } from "@/features/community/reviews";
import { lessonTypes, type LessonType } from "@/features/authoring/document";
import { lessonPath } from "@/features/catalogue/filters";
import type { CatalogueLesson } from "@/server/catalogue/service";
import { SubjectArt, artFor } from "./discovery-choices";
import { BrandMark } from "./brand";
import {RatingBadge} from './community/stars';

export type CardLesson = Pick<CatalogueLesson, "lessonId" | "revisionId" | "title" | "description" | "ageMin" | "ageMax" | "minutes" | "activityType" | "subject" | "pages"> & Partial<Pick<CatalogueLesson, "ratingAverage" | "ratings" | "subjectIcon" | "contributed" | "tag" | "premium">>;
// Every card says who made it: a Entrello badge and colours, or the community ones. Favourites glow.
export function CardRibbons({ community, communityLabel = "Made by a parent" }: { community: boolean; communityLabel?: string }) {
  return <span className="card-ribbons">{community ? <span className="card-ribbon is-community"><Users size={13} aria-hidden="true" />{communityLabel}</span> : <span className="card-ribbon is-entrello"><BrandMark size={19} />Made by Entrello</span>}</span>;
}
// One ribbon wrapped across the card's bottom-right corner, off the page image: New, then Popular, then Favourite.
export function CardLabel({ tag, favourite }: { tag?: CardTag | null; favourite: boolean }) {
  const label = tag === "new" ? { kind: "is-new", text: "New", icon: Sparkles, title: undefined } : tag === "hot" ? { kind: "is-hot", text: "Popular", icon: Flame, title: "Saved or downloaded by many parents this week" } : favourite ? { kind: "is-favourite", text: "Favourite", icon: Star, title: "Parents’ favourite: rated 4.7 or more" } : null;
  if (!label) return null;
  const Icon = label.icon;
  return <span className={`card-corner ${label.kind}`} title={label.title}><span><Icon size={11} aria-hidden="true" />{label.text}</span></span>;
}
// The Entrello seal that sits on the edge of signature cards; the ribbon carries the words.
export function EntrelloSeal() { return <span className="entrello-seal" aria-hidden="true"><BrandMark size={32} /></span>; }
// Saving happens on the lesson page itself, not on cards.
export function SubjectChip({ name, icon }: { name: string; icon?: string | null }) {
  return <span className="subject-chip"><span className="subject-chip-art" aria-hidden="true"><SubjectArt subject={artFor(name, icon)} /></span>{name}</span>;
}
// preview=false renders the subject illustration instead of the watermarked page (design reference).
export function LessonCard({ lesson, preview = true, href, ribbon, children }: { lesson: CardLesson; preview?: boolean; href?: string; ribbon?: string; children?: ReactNode }) {
  const favourite = isFavourite(lesson.ratingAverage, lesson.ratings);
  return <article className={`lesson-card ${lesson.contributed ? "is-community" : "is-entrello"}${favourite ? " is-favourite" : ""}`}>
    <div className="lesson-art-wrap lesson-thumb"><span className="age-badge">Ages {lesson.ageMin}–{lesson.ageMax}</span>
      <CardRibbons community={!!lesson.contributed} communityLabel={ribbon} />
      {preview ? <img src={`/api/lessons/${lesson.revisionId}/preview?page=1&size=card`} alt="" loading="lazy" decoding="async" width={794} height={1123} /> : <SubjectArt subject={artFor(lesson.subject, lesson.subjectIcon)} />}
    </div>
    <div className="lesson-card-body">{!lesson.contributed && <EntrelloSeal />}<div className="card-label-row"><SubjectChip name={lesson.subject} icon={lesson.subjectIcon}/>{lesson.premium && <PremiumBadge />}<RatingBadge average={lesson.ratingAverage??null} total={lesson.ratings??0}/></div>
      <h3><Link href={href ?? lessonPath(lesson.title, lesson.lessonId)}>{lesson.title}<ArrowUpRight size={20} aria-hidden="true" /></Link></h3>
      <p>{lesson.description}</p>
      <div className="lesson-meta"><span><Clock3 size={15} aria-hidden="true" />{lesson.minutes} min</span><span><Files size={15} aria-hidden="true" />{lesson.pages} {lesson.pages === 1 ? "page" : "pages"}</span><span><Shapes size={15} aria-hidden="true" />{lessonTypes[lesson.activityType as LessonType] ?? lesson.activityType}</span></div>
      {children}
    </div>
    <CardLabel tag={lesson.tag} favourite={favourite} />
  </article>;
}
