import type { Pool } from "pg";
import { viewerAccess } from "../subscriptions/service";

// What a page may show this viewer. A premium lesson's answers never reach a free viewer's page; read-aloud
// is Premium on every lesson. The server routes enforce the same rules (src/server/access/premium.ts).
export type LessonAccess = { locked: boolean; audioLocked: boolean; signedIn: boolean };
export async function lessonForViewer<T extends { lesson: { premium: boolean; answers: string[] } }>(pool: Pool, actor: string | null, data: T): Promise<T & { access: LessonAccess }> {
  const access = await viewerAccess(pool, actor), locked = data.lesson.premium && !access.premium;
  // A copy: the lesson object may be shared through the landing-page cache.
  return { ...data, lesson: locked ? { ...data.lesson, answers: [] } : data.lesson, access: { locked, audioLocked: !access.premium, signedIn: access.signedIn } };
}
export async function pathForViewer(pool: Pool, actor: string | null, path: { premium: boolean }) {
  const access = await viewerAccess(pool, actor);
  return { locked: path.premium && !access.premium, premium: access.premium, signedIn: access.signedIn };
}
