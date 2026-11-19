import Link from "next/link";
import { ArrowLeft, Backpack, BadgeCheck, Bookmark, CircleHelp, Clock3, Copyright, Download, Files, Lightbulb, MessagesSquare, Printer, Shapes, Smartphone, Tag } from "lucide-react";
import { PageViewer } from "@/components/catalogue/page-viewer";
import { ShareButton } from "@/components/catalogue/share-button";
import { LessonCard, SubjectChip } from "@/components/lesson-card";
import { PathCard } from "@/components/paths/path-card";
import { lessonTypes, type LessonType } from "@/features/authoring/document";
import { splitAnswer } from "@/features/catalogue/answers";
import { catalogueHref, difficulties, lessonPath, noFilters, type Difficulty } from "@/features/catalogue/filters";
import { renderFilename } from "@/server/render/service";
import { SheetImage } from "@/components/studio/lesson-preview";
import { DownloadButton } from "@/components/catalogue/download-button";
import { ListenPlayer } from "@/components/catalogue/listen-player";

import {SaveButton} from '@/components/library/save-button';
import {AddToPlan} from '@/components/plans/add-to-plan';
import type {CatalogueLesson,publishedLesson} from '@/server/catalogue/service';
import type {PathView} from '@/server/paths/service';
import type {Community} from '@/server/community/service';
import {CommunitySection} from '@/components/community/community-section';
import {RatingBadge} from '@/components/community/stars';
import {GoPremium} from '@/components/premium/go-premium';
import {PremiumBadge} from '@/components/premium/premium-badge';
import type {LessonAccess} from '@/server/access/viewer';
type PublishedLesson=NonNullable<Awaited<ReturnType<typeof publishedLesson>>>;
// access: what this viewer may use. A locked lesson arrives without its answers (lessonForViewer).
export function LessonDetail({lesson,pages,counts,community,paths,related,access,admin=false}:{admin?:boolean;lesson:PublishedLesson['lesson'];pages:PublishedLesson['pages'];counts:PublishedLesson['counts'];community:Community;paths:PathView[];related:CatalogueLesson[];access:LessonAccess}){
  const {locked,audioLocked,signedIn}=access;
  const base = `/api/lessons/${lesson.id}/download`, list = (items: string[]) => <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
  const answers = (items: string[]) => <ul className="answer-list">{items.map((item, index) => { const { question, answer } = splitAnswer(item); return <li key={index}>{question && <strong>{question}</strong>}{question && answer ? " " : ""}{answer}</li>; })}</ul>;
  const reviewed = new Date(lesson.approved_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return <div className="container detail-page lesson-page">
    <nav aria-label="Breadcrumb" className="breadcrumbs"><Link href="/explore#lessons" className="back-link"><ArrowLeft size={17} aria-hidden="true" /> Explore</Link><span aria-hidden="true">/</span><Link href={catalogueHref({ ...noFilters, subject: lesson.subject_id })}>{lesson.subject}</Link><span aria-hidden="true">/</span><Link href={catalogueHref({ ...noFilters, subject: lesson.subject_id, topic: lesson.topic_slug })}>{lesson.topic}</Link></nav>
    <div className="lesson-detail">
      <div className="lesson-sheets"><h2 className="sr-only">Lesson pages</h2>{pages.map(page => locked && page.page_number > 1 ? <figure key={page.page_number} className="preview-sheet image-page-preview is-locked"><div className="locked-sheet"><GoPremium where="lesson" signedIn={signedIn} compact /></div><figcaption>Page {page.page_number} of {pages.length}</figcaption></figure> : <figure key={page.page_number} className="preview-sheet image-page-preview"><SheetImage src={`/api/lessons/${lesson.id}/preview?page=${page.page_number}`} alt={`Page ${page.page_number}: ${page.alt_text}`} /><PageViewer src={locked?`/api/lessons/${lesson.id}/preview?page=${page.page_number}`:`${base}?format=page&page=${page.page_number}&intent=view`} label={`Page ${page.page_number} of ${lesson.title}`} /><figcaption>Page {page.page_number} of {pages.length}</figcaption></figure>)}
        <dl className="lesson-counts" aria-label="How families have used this lesson">{([[Printer, "Printed", counts.prints], [Download, "Downloaded", counts.downloads], [Bookmark, "Saved", counts.saves]] as const).map(([Icon, label, total]) => <div key={label}><dt><Icon size={15} aria-hidden="true" />{label}</dt><dd>{total.toLocaleString("en-GB")}</dd></div>)}</dl></div>
      <div className="detail-copy"><div className="lesson-subject"><SubjectChip name={lesson.subject} icon={lesson.subject_icon} /><span>{lesson.topic}</span></div><h1>{lesson.title}</h1>{lesson.premium && <PremiumBadge size="md" />}{lesson.description && <p className="detail-intro">{lesson.description}</p>}
        <div className="detail-meta"><span>Ages {lesson.age_min}–{lesson.age_max}</span><span><Clock3 size={16} aria-hidden="true" />About {lesson.minutes} min</span><span><Files size={16} aria-hidden="true" />{pages.length} A4 {pages.length === 1 ? "page" : "pages"}</span><span><Shapes size={16} aria-hidden="true" />{lessonTypes[lesson.activity_type as LessonType]}</span><span>{difficulties[lesson.difficulty as Difficulty]}</span><RatingBadge average={community.summary.average} total={community.summary.total}/></div>
        <div className="resource-actions lesson-actions">{lesson.status === "approved" && lesson.visibility === "public" && <ShareButton path={lessonPath(lesson.title, lesson.lesson_id)} title={lesson.title} />}<SaveButton kind="lesson" id={lesson.lesson_id} revisionId={lesson.id}/>{!locked && <AddToPlan kind="lesson" id={lesson.lesson_id} revisionId={lesson.id}/>}</div>
        {lesson.read_aloud_at && audioLocked && <section className="lesson-listen is-locked"><GoPremium where="audio" signedIn={signedIn} compact /></section>}
        {lesson.read_aloud_at && !audioLocked && <section className="lesson-listen" aria-labelledby="listen-title"><ListenPlayer seed={lesson.id} src={`/api/lessons/${lesson.id}/read-aloud?v=${encodeURIComponent(new Date(lesson.read_aloud_at).toISOString())}`} /></section>}
        {lesson.tags.length > 0 && <section className="lesson-tags" aria-labelledby="tags-title"><h2 id="tags-title"><Tag size={17} aria-hidden="true" />Tags</h2><ul>{lesson.tags.map((tag: string) => <li key={tag}><Link href={catalogueHref({ ...noFilters, tag })}>{tag}</Link></li>)}</ul></section>}
        {locked ? <GoPremium where="lesson" signedIn={signedIn} /> : <section className="download-panel" aria-labelledby="download-title"><h2 id="download-title">Print and teach</h2>
          <div className="download-primary"><a className="button button-primary" href={`${base}?format=pdf&intent=print`} target="_blank" rel="noopener"><Printer size={17} aria-hidden="true" />Print lesson</a><DownloadButton href={`${base}?format=pdf`} label="Download PDF" filename={renderFilename(lesson.title, "pdf")} /></div>
          <div className="download-secondary"><DownloadButton href={`${base}?format=guide`} label="Parent guide and answers (PDF)" filename={renderFilename(lesson.title, "guide")} />
            {pages.map(page => <DownloadButton key={page.page_number} href={`${base}?format=page&page=${page.page_number}`} label={`Page ${page.page_number} as an image`} filename={renderFilename(lesson.title, `page-${page.page_number}` as "page-1")} />)}</div>
          <p className="field-help">The child&apos;s pages and the parent guide are separate, so answers stay with you.</p>
          {admin && <div className="download-secondary admin-originals"><p className="field-help">Admins only: each page exactly as stored, without the Entrello footer.</p>
            {pages.map(page => <DownloadButton key={page.page_number} href={`/api/lessons/${lesson.id}/original?page=${page.page_number}`} label={`Page ${page.page_number} original (no footer)`} filename={renderFilename(lesson.title, "page-1").replace(/-page-1-entrello\.png$/, `-page-${page.page_number}-original.webp`)} />)}</div>}</section>}
        {lesson.objectives.length > 0 && <section className="guidance-block"><h2><Lightbulb size={20} aria-hidden="true" /> What you&apos;ll explore</h2>{list(lesson.objectives)}</section>}
        {lesson.prerequisites.length > 0 && <section className="guidance-block"><h2><Backpack size={20} aria-hidden="true" /> What to know first</h2>{list(lesson.prerequisites)}</section>}
        {lesson.parent_guidance.trim() && <section className="guidance-block"><h2><MessagesSquare size={20} aria-hidden="true" /> How to teach it</h2><p className="guidance-text">{lesson.parent_guidance}</p></section>}
        {lesson.answers.length > 0 && <section className="guidance-block answers-box"><h2><CircleHelp size={20} aria-hidden="true" /> Answers and discussion notes</h2>{answers(lesson.answers)}</section>}
        <p className="trust-note"><BadgeCheck size={18} aria-hidden="true" /><span>{lesson.contributed ? <>Made by {lesson.creator_slug ? <Link href={`/creators/${lesson.creator_slug}`}>{lesson.creator_name}</Link> : "a Entrello parent"} and checked by a Entrello editor</> : lesson.origin === "ai" ? "Made with AI assistance and checked by a Entrello editor" : "Checked by a Entrello editor"} on {reviewed}. Age ranges are a guide; you know your child best.</span></p>
        <p className="trust-note use-note"><Copyright size={18} aria-hidden="true" /><span>For use at home with your own children, or at no extra charge with your own class. Not for resale, sharing online or other commercial use. <Link href="/copyright">Copyright and use</Link></span></p>
      </div>
    </div>
    <details className="print-help"><summary><Printer size={20} aria-hidden="true" /> Printing tips</summary>
      <div className="print-help-grid">
        <div><h3>On a computer</h3><ul><li>Open the PDF and print on A4 at <strong>actual size</strong> (100%), not “fit to page”.</li><li>For two pages, print double-sided and flip on the <strong>long edge</strong>.</li><li>Black and white works well; colour is a bonus.</li></ul></div>
        <div><h3><Smartphone size={18} aria-hidden="true" /> On a phone or tablet</h3><ul><li>Download the PDF, open it, then choose <strong>Share → Print</strong>.</li><li>If your printer isn&apos;t listed, save the PDF to email or print it later.</li></ul></div>
        <div><h3>No printer?</h3><ul><li>Show the page on a tablet and talk through it together.</li><li>Copy the activity onto paper; the parent guide explains each step.</li></ul></div>
      </div></details>
    <CommunitySection kind="lesson" id={lesson.lesson_id} revisionId={lesson.id} title={lesson.title} initial={community}/>
    {paths.length > 0 && <section className="lesson-more" aria-labelledby="lesson-paths-title"><h2 id="lesson-paths-title">{paths.length === 1 ? "Part of this learning path" : "Part of these learning paths"}</h2><p>Follow this lesson as one step in a longer journey.</p><div className="path-grid">{paths.map(path => <PathCard key={path.pathId} path={path} />)}</div></section>}
    {related.length > 0 && <section className="lesson-more" aria-labelledby="related-title"><h2 id="related-title">You might also like</h2><p>More lessons on similar ideas to keep the curiosity going.</p><div className="lesson-grid">{related.map(item => <LessonCard key={item.lessonId} lesson={item} />)}</div></section>}
  </div>;
}
