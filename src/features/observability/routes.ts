// Turns a browser path into its route template (/lessons/a-slug → /lessons/[slug]) so web-vitals reports
// carry no slugs, ids or query strings. Shared by the browser reporter and the /api/vitals route.
const dynamic: Array<[RegExp, string]> = [
  [/^\/lessons\/[^/]+$/, "/lessons/[slug]"],
  [/^\/paths\/[^/]+$/, "/paths/[slug]"],
  [/^\/creators\/[^/]+$/, "/creators/[slug]"],
  [/^\/blog\/[^/]+$/, "/blog/[slug]"],
  [/^\/lesson-revisions\/[^/]+$/, "/lesson-revisions/[id]"],
  [/^\/path-revisions\/[^/]+$/, "/path-revisions/[id]"],
  [/^\/my-lessons\/(?!new$)[^/]+$/, "/my-lessons/[id]"],
  [/^\/my-paths\/(?!new$)[^/]+$/, "/my-paths/[id]"],
  [/^\/plan\/.+$/, "/plan/[...rest]"],
  [/^\/admin\/.+$/, "/admin/*"]
];
export const staticRoutes = new Set(["/", "/about", "/account", "/admin", "/blog", "/blog/all", "/contribution-terms", "/copyright", "/explore", "/forgot-password", "/goodbye", "/help", "/library",
  "/my-lessons", "/my-lessons/new", "/my-paths", "/my-paths/new", "/paths", "/plan", "/privacy", "/reset-password", "/sign-in", "/sign-up", "/suggest-subject", "/verify-email"]);
export const routeTemplates = new Set([...staticRoutes, ...dynamic.map(([, template]) => template), "other"]);

export function routeTemplate(pathname: string) {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (staticRoutes.has(path)) return path;
  for (const [pattern, template] of dynamic) if (pattern.test(path)) return template;
  return "other";
}

export const vitalNames = ["LCP", "INP", "CLS", "TTFB", "FCP"] as const;
export type VitalName = typeof vitalNames[number];
