import type { Pool } from "pg";
import { lessonForViewer } from "../access/viewer";
import { lessonPath } from "@/features/catalogue/filters";
import type { publishedLesson } from "./service";
import type { ShowcaseLesson } from "@/components/landing-story";

type Published = NonNullable<Awaited<ReturnType<typeof publishedLesson>>>;
// The lesson the landing page shows off, as this viewer may see it: a Premium lesson keeps its answers and
// every page after the first for Premium viewers (page 2 would be a locked image for everyone else).
export async function landingShowcase(pool: Pool, actor: string | null, found: Published | null): Promise<ShowcaseLesson | null> {
  if (!found) return null;
  const { lesson: l, pages, access } = await lessonForViewer(pool, actor, found);
  return { revisionId: l.id, href: lessonPath(l.title, l.lesson_id), title: l.title, description: l.description, subject: l.subject, ageMin: l.age_min, ageMax: l.age_max, minutes: l.minutes,
    pages: access.locked ? Math.min(1, pages.length) : pages.length, guidance: l.parent_guidance ?? "", answers: l.answers ?? [] };
}
