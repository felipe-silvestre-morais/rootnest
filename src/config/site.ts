export const site = {
  name: "Rootnest",
  description: "Thoughtful lessons for curious minds. Parent-led learning for children aged 3–13.",
} as const;

// Printed watermark address. SITE_ADDRESS is a bare host chosen at launch; until then use APP_URL's host.
export function readSiteAddress(env: Record<string, string | undefined> = process.env) {
  const configured = env.SITE_ADDRESS?.trim().toLowerCase();
  if (configured) {
    if (!/^(?=.{3,63}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(configured)) throw new Error("SITE_ADDRESS must be a bare host such as rootnest.app.");
    return { address: configured, url: `https://${configured}` };
  }
  try {
    const url = new URL(env.APP_URL ?? "");
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return { address: url.host.replace(/^www\./, ""), url: url.origin };
  } catch { /* Fall through to the brand name; renders never fail on missing address configuration. */ }
  return { address: "rootnest", url: "" };
}

// Search engines index only a production site that opts in at launch; local and staging never.
export function searchIndexing(env: Record<string, string | undefined> = process.env) {
  return (env.APP_ENV ?? env.NODE_ENV) === "production" && env.SEARCH_INDEXING === "true";
}
// Absolute origin for canonical links, the sitemap and Open Graph images.
export function siteOrigin(env: Record<string, string | undefined> = process.env) {
  try { const url = new URL(env.APP_URL ?? ""); if (["http:", "https:"].includes(url.protocol)) return url.origin; } catch { /* Local default below. */ }
  return "http://127.0.0.1:3000";
}
// ISO 8601 duration for structured data, e.g. 25 → "PT25M".
export const isoMinutes = (minutes: number) => `PT${Math.max(1, Math.round(minutes))}M`;
// Child profiles (Spec 17) stay off in production until the privacy notice covers them.
export function childProfilesEnabled(env: Record<string, string | undefined> = process.env) {
  return (env.APP_ENV ?? env.NODE_ENV) !== "production" || env.CHILD_PROFILES_ENABLED === "true";
}
