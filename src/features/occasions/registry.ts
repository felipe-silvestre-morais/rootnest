// Occasion themes: seasonal decorations an administrator switches on for the whole site, such as Christmas.
// A theme never changes Rootnest's colours or layout. It only adds small pictures and gentle motion on top
// (src/components/occasions). To add one, list it here, draw its pieces and map them in occasion-decor.tsx.
export const occasions = {
  christmas: { label: "Christmas", description: "Twinkling lights under the menu, a Santa hat on the logo, falling snow on the welcome pictures, holly and a snowy footer." }
} as const;

export type OccasionId = keyof typeof occasions;
// "none" means no theme: the site looks as it always does.
export type Occasion = OccasionId | "none";

export const occasionIds = Object.keys(occasions) as OccasionId[];
export const isOccasionId = (value: unknown): value is OccasionId => typeof value === "string" && Object.hasOwn(occasions, value);

// Anything unknown, such as a theme that was removed from the code, reads as no theme.
export function occasionFrom(value: unknown): Occasion { return isOccasionId(value) ? value : "none"; }

// The admin area keeps its own look and never shows decorations.
export const showsOccasion = (pathname: string) => pathname !== "/admin" && !pathname.startsWith("/admin/");

// Visitors can hide the decorations in their own browser; staff can preview with ?occasion=christmas or ?occasion=none.
export const hiddenKey = "rootnest-occasion-hidden";
export const previewKey = "rootnest-occasion-preview";
export function previewFrom(search: string): Occasion | null {
  const value = new URLSearchParams(search).get("occasion");
  return value === null ? null : occasionFrom(value);
}
// What a visitor sees: a preview wins over the site setting, and hiding wins over both.
export function visibleOccasion({ site, preview, hidden, pathname }: { site: Occasion; preview: Occasion | null; hidden: boolean; pathname: string }): Occasion {
  if (hidden || !showsOccasion(pathname)) return "none";
  return preview ?? site;
}
