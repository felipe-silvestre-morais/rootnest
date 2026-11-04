# Spec 11 — Public catalogue, search and lesson discovery

> Update, 4 November 2026 at the owner's request (migration 0048): without search words, Explore orders lessons and paths in five steps, each taking at most 4 items so one busy day cannot push everything else down:
> 1. **New:** Rootnest's own, published in the last 7 days, newest first.
> 2. **Popular this week:** at least 3 saves or downloads in the last 3 days, most first. Downloads are now also counted per day (`lesson_stat_day`); only totals are kept, never who.
> 3. **New parents' favourites:** a parent's lesson or path published in the last 30 days with the "Parents' favourite" ribbon (4.7 or more from at least 3 ratings).
> 4. **Like what you saved:** for a signed-in parent, lessons or paths that share a tag (or, less strongly, the subject) with what they saved. Saved items themselves are not lifted.
> 5. **The rest:** rated items (3 ratings or more) by rating, then newest.
>
> A card has at most one label, as a ribbon wrapped across the bottom-right corner of the card: **New** or **Popular** for cards lifted by steps 1 and 2 (so a label still means something when many lessons are new at once), otherwise **Favourite** for a parents' favourite. The page image keeps only the "Made by" ribbon. Filters apply first and the order holds within them. A search keeps the best matches first.

> Revised 30 October 2026: Explore is one page with Lessons and Learning paths tabs. Age, subject, Made by and More filters sit in one compact, pinned bar and open on demand, with chosen filters shown as removable chips. This replaces the always-visible age and subject tiles.

Implements roadmap 11 at the owner's request of 28 October 2026. Ages 3–13, PostgreSQL, complete image pages, watermarked rendering (Spec 08) and editorial publication (Spec 10) remain fixed.

## What parents see

**Explore** (`/explore`) lists only lessons that an editor has approved and published, using the current published revision of each lesson. The illustrative sample lessons are removed from public pages. They remain only as private development fixtures and design-system examples. With nothing published, Explore says new lessons are being reviewed rather than showing fake ones.

Choices stay visible without dropdowns (Spec 02):
- age tiles for each age from 3 to 13;
- illustrated subject tiles for every subject;
- topic chips once a subject is chosen;
- chips for time ("Up to 15 min", "15–30 min", "Over 30 min"), lesson type and difficulty;
- a search box.

Every choice is a link that keeps the others, so pages work without JavaScript and can be shared. Results show 24 at a time with **Show more**. Cards show a watermarked preview of page 1, subject, ages, minutes, page count and type.

**Search** uses PostgreSQL full-text search (English) over title, summary, learning goals and parent guidance, weighted in that order, plus subject and topic names. A plain substring match on titles catches short or partial words. Relevance orders searched results, and newest published lessons come first otherwise.

**No matches** offers specific ways out with counts, such as all ages for this subject, every subject for this age, or search without the other filters, plus Clear filters.

**Lesson page** (`/lessons/<title-slug>-<lesson-id>`; an old title slug redirects to the canonical one) shows:
- breadcrumbs (Explore, subject, topic) and the lesson facts;
- the watermarked A4 page previews;
- what you'll explore, what to know first, and how to teach it (parent guidance);
- answers in a closed "Show answers" section, so parents can keep them for later;
- a download panel: lesson PDF (primary), page images and the separate parent guide PDF;
- printing help: print at actual size on A4, double-sided flip on the long edge, phone steps, and what to do without a printer;
- a trust note with the review date, plus "Made with AI assistance and checked by a Rootnest editor" for AI-origin lessons.

Downloads are fetched with visible progress and plain-language retry if preparing the file fails, with an ordinary link as a fallback.

## Lesson data added

Each revision gains **estimated minutes** (5–120, default 15) and a **lesson type**: explain and practise, hands-on play, puzzle or challenge, colour/draw/talk, or quick quiz. Both are edited in Lesson Studio, frozen with approval, and produced by the AI planner. The AI's type comes from the request's activity style, and its minutes are clamped. Prompt version 2026-10-28.2.

## Access and performance

Catalogue queries run as the anonymous content actor, so row-level security alone limits them to approved public revisions; withdrawn or unpublished lessons disappear at once. A generated, weighted `tsvector` column with a GIN index and filter indexes back the queries. Publishing warms the page-preview cache so the first visitors don't wait for rendering. Previews and downloads keep Spec 08's authorisation and watermark.

## Out of scope

Saving lessons (Spec 13), ratings (Spec 14), learning paths (Spec 12), sitemaps and SEO review (Spec 15), and languages other than English.

## Acceptance

Published lessons appear for each matching age, subject, topic, time, type, difficulty and search, and unpublished, withdrawn and draft lessons never appear. Empty results offer working alternatives. The lesson page shows previews, guidance and answers, and downloads work. Pages are accessible and fit desktop and phone without horizontal scrolling.
