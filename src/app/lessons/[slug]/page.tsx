import {cache} from 'react';
import {headers} from 'next/headers';
import {notFound,permanentRedirect} from 'next/navigation';
import {parseLessonSlug,slugify,lessonPath} from '@/features/catalogue/filters';
import {publishedLesson,relatedLessons} from '@/server/catalogue/service';
import {pathsWithLesson} from '@/server/paths/service';
import {communityFor} from '@/server/community/service';
import {track} from '@/server/analytics/track';
import {subjectKey} from '@/server/analytics/events';
import {currentParent} from '@/server/auth/session';
import {lessonForViewer} from '@/server/access/viewer';
import {getPool} from '@/server/db/client';
import {LessonDetail} from '@/components/catalogue/lesson-detail';
import {StructuredData} from '@/components/structured-data';
import {isoMinutes,siteOrigin} from '@/config/site';

export const dynamic = "force-dynamic";
// The metadata and the page both need the lesson; cache() reads it once per request.
const load = cache(async (slug: string) => {
  const parsed = parseLessonSlug(slug);
  return parsed ? { parsed, data: await publishedLesson(getPool(), parsed.lessonId) } : null;
});
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const found = await load((await params).slug);
  if (!found?.data) return { title: "Lesson not found" };
  const { lesson } = found.data, description = lesson.description || `A printable ${lesson.subject} lesson for ages ${lesson.age_min}–${lesson.age_max}.`;
  return { title: lesson.title, description, alternates: { canonical: lessonPath(lesson.title, lesson.lesson_id) },
    openGraph: { type: "article", title: lesson.title, description, images: [{ url: `/api/lessons/${lesson.id}/preview?page=1`, alt: `Page 1 of ${lesson.title}` }] } };
}

export default async function LessonPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug, found = await load(slug);
  if (!found?.data) notFound();
  const parent = await currentParent(), viewer = parent?.id ?? null, { lesson, pages, counts, access } = await lessonForViewer(getPool(), viewer, found.data);
  // Titles can change between revisions; old addresses keep working.
  if (found.parsed.titleSlug !== slugify(lesson.title)) permanentRedirect(lessonPath(lesson.title, lesson.lesson_id));
  const [community, paths, related] = await Promise.all([communityFor(getPool(), null, "lesson", lesson.lesson_id), pathsWithLesson(getPool(), lesson.lesson_id), relatedLessons(getPool(), lesson)]), request = await headers(), origin = siteOrigin();
  track(getPool(), "lesson_view", { headers: request, actor: viewer ?? undefined, dims: { subject: subjectKey(lesson.subject), age: lesson.age_min, source: lesson.origin === "ai" ? "ai" : lesson.creator_slug ? "parent" : "curated" } });
  return <>
    <StructuredData data={{ "@context": "https://schema.org", "@type": "LearningResource", name: lesson.title, description: lesson.description, keywords: lesson.tags.join(", "), url: `${origin}${lessonPath(lesson.title, lesson.lesson_id)}`,
      image: `${origin}/api/lessons/${lesson.id}/preview?page=1`, learningResourceType: "Printable worksheet", educationalUse: "Parent-led lesson", inLanguage: "en-GB", isAccessibleForFree: !lesson.premium,
      typicalAgeRange: `${lesson.age_min}-${lesson.age_max}`, timeRequired: isoMinutes(lesson.minutes), about: lesson.topic, teaches: lesson.objectives, datePublished: lesson.first_published,
      publisher: { "@type": "Organization", name: "Entrello" },
      ...(community.summary.total && community.summary.average != null ? { aggregateRating: { "@type": "AggregateRating", ratingValue: community.summary.average, ratingCount: community.summary.total, bestRating: 5, worstRating: 1 } } : {}) }} />
    <LessonDetail lesson={lesson} pages={pages} counts={counts} community={community} paths={paths} related={related} access={access} admin={parent?.role === "admin"} />
  </>;
}
