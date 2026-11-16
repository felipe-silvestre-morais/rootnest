import Link from "next/link";
import { BadgeCheck, Check, Search, Sparkles, Users, X } from "lucide-react";
import { FilterMenu } from "./filter-menu";
import { lessonTypes } from "@/features/authoring/document";
import { ages, catalogueHref, noFilters, difficulties, hasFilters, timeBands, type CatalogueFilters, type MadeBy } from "@/features/catalogue/filters";

import { artFor, type ArtKey } from "@/features/subjects/illustrations";
// The subject illustration library (src/features/subjects/illustrations.ts); admins choose one per subject.
export { artFor };

export function SubjectArt({ subject }: { subject: ArtKey }) {
  return <svg viewBox="0 0 120 96" fill="none" aria-hidden="true" className="subject-art">
    {subject === "all" && <>
      <rect x="19" y="24" width="43" height="54" rx="9" fill="#ffab90" transform="rotate(-12 19 24)" />
      <rect x="63" y="13" width="41" height="57" rx="9" fill="#b5a0ee" transform="rotate(12 63 13)" />
      <path d="m59 25 8 16 18 2-13 12 3 18-16-9-16 9 3-18-13-12 18-2Z" fill="#ffdc71" stroke="#be8f2c" strokeWidth="2" strokeLinejoin="round" />
      <path d="m23 13 3 6m-11 0 5 1m80 61 5 4" stroke="#4057d6" strokeWidth="3" strokeLinecap="round" />
    </>}
    {subject === "Maths" && <>
      <rect x="21" y="14" width="78" height="68" rx="11" fill="#fff9ed" stroke="#c66a50" strokeWidth="3" />
      {[32, 48, 64].map(y => <path key={y} d={`M30 ${y}h60`} stroke="#cfaa8f" strokeWidth="3" />)}
      {[39, 55, 71].map(x => <rect key={x} x={x-5} y="23" width="11" height="18" rx="5" fill="#ed947a" />)}
      {[46, 62].map(x => <rect key={x} x={x-5} y="39" width="11" height="18" rx="5" fill="#7e8bea" />)}
      <rect x="66" y="55" width="11" height="18" rx="5" fill="#e3b64a" />
    </>}
    {subject === "Geography" && <>
      <circle cx="60" cy="44" r="31" fill="#92baf0" stroke="#465bb8" strokeWidth="2.5" />
      <path d="m43 19 18 6 3 12-11 10-11-4-10 7-3-10Zm21 29 18-6 7 12-14 16-7 5-5-13Z" fill="#ffe18e" stroke="#465bb8" strokeWidth="2" strokeLinejoin="round" />
      <path d="M98 40c0 23-17 40-38 40-12 0-23-5-31-14M60 81v8m-17 0h34" stroke="#465bb8" strokeWidth="3" strokeLinecap="round" />
    </>}
    {subject === "History" && <>
      <path d="M32 13h56m-56 70h56M38 14c0 22 4 24 22 34-18 10-22 12-22 34m44-68c0 22-4 24-22 34 18 10 22 12 22 34" fill="#fff7e5" stroke="#a8783c" strokeWidth="3" strokeLinecap="round" />
      <path d="M44 28h32c-3 8-8 12-16 16-8-4-13-8-16-16Zm-1 48c4-9 10-15 17-18 7 3 13 9 17 18Z" fill="#edc66b" />
      <path d="M60 47v9m-39-31 4 4m0-4-4 4m77 32 3 3m0-3-3 3" stroke="#a8783c" strokeWidth="2" strokeLinecap="round" />
    </>}
    {subject === "Art" && <>
      <path d="M61 14c-26-3-44 14-44 35 0 23 23 36 45 34 13-1 13-12 5-16-7-4-4-12 5-11 18 3 31 0 31-13 0-16-20-27-42-29Z" fill="#ffe1bf" stroke="#bc7c52" strokeWidth="2.5" />
      <circle cx="39" cy="36" r="7" fill="#ef977c" /><circle cx="60" cy="28" r="7" fill="#e9c45f" /><circle cx="82" cy="35" r="7" fill="#92acd9" /><circle cx="32" cy="58" r="7" fill="#ae94da" />
      <path d="m77 68 24-48c2-4 8-1 6 3L85 72Z" fill="#9b8adb" stroke="#6e59a0" strokeWidth="2" strokeLinejoin="round" />
      <path d="m77 68 8 4c-1 11-6 14-14 13 6-4 1-10 6-17Z" fill="#e78f77" stroke="#ad6b54" strokeWidth="2" />
    </>}
    {subject === "Bible" && <>
      <path d="M32 15h58v65H32c-9 0-12-8-12-15V27c0-8 4-12 12-12Z" fill="#aa98dd" stroke="#6e559e" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M32 15v53m0 0h58v13H32c-13 0-13-13 0-13Z" fill="#fff9e7" stroke="#6e559e" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M61 28v27m-10-17h20" stroke="#fff2c0" strokeWidth="5" strokeLinecap="round" />
      <path d="m73 69 1 20 7-5 7 3V69" fill="#efac8c" stroke="#b47760" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="m103 19 3 5m-9-1 5 1" stroke="#d5a445" strokeWidth="2" strokeLinecap="round" />
    </>}
    {subject === "Music" && <>
      <path d="M46 67V25l49-10v43" stroke="#5a66b4" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M46 25v13l49-10V15Z" fill="#9ca9ed" stroke="#5a66b4" strokeWidth="2" />
      <ellipse cx="34" cy="69" rx="13" ry="10" transform="rotate(-20 34 69)" fill="#efab91" stroke="#b7765f" strokeWidth="2" />
      <ellipse cx="83" cy="60" rx="13" ry="10" transform="rotate(-20 83 60)" fill="#af9ddd" stroke="#7960a9" strokeWidth="2" />
      <path d="m21 25 3 7 8 1-6 5 1 8-6-4-7 4 2-8-6-5 8-1Z" fill="#f7d67c" />
      <path d="m64 79 3 4m0-4-3 4" stroke="#b88b43" strokeWidth="2" strokeLinecap="round" />
    </>}
    {subject === "Science" && <>
      <path d="M45 16h30m-25 0v28L27 76c-3 5 0 9 7 9h52c7 0 10-4 7-9L70 44V16" fill="#fffdfd" stroke="#7052ad" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m42 59-14 20c-1 2 1 4 5 4h54c4 0 6-2 5-4L78 59c-12 8-24-7-36 0Z" fill="#b4a0ee" />
      <circle cx="57" cy="68" r="4" fill="#fff" /><circle cx="72" cy="76" r="3" fill="#fff" />
      <circle cx="86" cy="31" r="7" fill="#ffcf76" /><circle cx="98" cy="13" r="4" fill="#ea9a85" />
      <path d="m27 29 4 4m0-4-4 4" stroke="#7052ad" strokeWidth="2" strokeLinecap="round" />
    </>}
    {subject === "Astronomy" && <>
      <circle cx="58" cy="50" r="24" fill="#b5a0ee" stroke="#6e559e" strokeWidth="2.5" />
      <path d="M41 40c6 4 18 5 30-1M38 55c8 3 22 3 37-4" stroke="#8d74c9" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="58" cy="52" rx="43" ry="11" transform="rotate(-14 58 52)" stroke="#d48b6f" strokeWidth="3.5" />
      <path d="m98 14 2 6 6 1-5 4 2 6-5-4-5 4 1-6-4-4 6-1Z" fill="#ffdc71" stroke="#be8f2c" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="20" cy="22" r="3" fill="#ffdc71" /><circle cx="101" cy="80" r="2.5" fill="#ffdc71" /><circle cx="18" cy="76" r="2" fill="#4057d6" />
    </>}
    {subject === "Nature" && <>
      <path d="M30 80C24 48 42 22 76 16c4 34-12 58-46 64Z" fill="#9fd4ae" stroke="#3f7d55" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M30 80c10-18 22-34 40-56M44 58l-12-4m22-12-4-12" stroke="#3f7d55" strokeWidth="2" strokeLinecap="round" />
      {[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cx="91" cy="60" rx="6" ry="11" transform={`rotate(${angle} 91 72)`} fill="#ffab90" stroke="#c66a50" strokeWidth="1.5" />)}
      <circle cx="91" cy="72" r="5" fill="#ffdc71" stroke="#be8f2c" strokeWidth="1.5" />
      <path d="M91 79v12" stroke="#3f7d55" strokeWidth="2.5" strokeLinecap="round" />
    </>}
    {subject === "Languages" && <>
      <path d="M16 18h52a8 8 0 0 1 8 8v24a8 8 0 0 1-8 8H38l-12 11V58h-10a8 8 0 0 1-8-8V26a8 8 0 0 1 8-8Z" fill="#9ca9ed" stroke="#4057d6" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M52 40h50a8 8 0 0 1 8 8v22a8 8 0 0 1-8 8h-8v11L82 78H52a8 8 0 0 1-8-8V48a8 8 0 0 1 8-8Z" fill="#ffe1bf" stroke="#bc7c52" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M22 32h36M22 43h24" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <circle cx="64" cy="59" r="4" fill="#bc7c52" /><circle cx="77" cy="59" r="4" fill="#bc7c52" /><circle cx="90" cy="59" r="4" fill="#bc7c52" />
    </>}
    {subject === "Computing" && <>
      <rect x="24" y="16" width="72" height="50" rx="7" fill="#eae4ff" stroke="#4057d6" strokeWidth="3" />
      <rect x="31" y="23" width="58" height="36" rx="3" fill="#fff" />
      <path d="m45 34-7 7 7 7m30-14 7 7-7 7m-11-17-8 20" stroke="#6e559e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 70h92l-6 12H20Z" fill="#9ca9ed" stroke="#4057d6" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M52 76h16" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    </>}
    {subject === "Sport" && <>
      <circle cx="66" cy="48" r="30" fill="#fff" stroke="#2b304b" strokeWidth="2.5" />
      <path d="m66 36 11 8-4 13H59l-4-13Z" fill="#2b304b" />
      <path d="M66 36V19m11 25 15-6m-19 19 9 14m-23-14-9 14m-4-19-15-6" stroke="#2b304b" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 34h16M8 48h18M12 62h16" stroke="#ffab90" strokeWidth="4" strokeLinecap="round" />
      <path d="m101 15 2 5m4-1-5 1" stroke="#be8f2c" strokeWidth="2" strokeLinecap="round" />
    </>}
    {subject === "Cooking" && <>
      <path d="M50 22c-5-6 5-9 0-15M62 22c-5-6 5-9 0-15M74 22c-5-6 5-9 0-15" stroke="#b5a0ee" strokeWidth="3" strokeLinecap="round" />
      <path d="M24 38h72v30c0 10-8 16-18 16H42c-10 0-18-6-18-16Z" fill="#ffab90" stroke="#c66a50" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M18 34h84v8H18Z" fill="#ffdc71" stroke="#be8f2c" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M24 50H12m84 0h12" stroke="#c66a50" strokeWidth="4" strokeLinecap="round" />
      <circle cx="46" cy="58" r="4" fill="#fff4ec" /><circle cx="62" cy="64" r="3" fill="#fff4ec" /><circle cx="76" cy="56" r="3.5" fill="#fff4ec" />
    </>}
    {subject === "Building" && <>
      <rect x="18" y="56" width="32" height="26" rx="4" fill="#9ca9ed" stroke="#4057d6" strokeWidth="2.5" />
      <rect x="54" y="56" width="32" height="26" rx="4" fill="#ffab90" stroke="#c66a50" strokeWidth="2.5" />
      <rect x="36" y="28" width="32" height="26" rx="4" fill="#ffdc71" stroke="#be8f2c" strokeWidth="2.5" />
      <path d="m52 6 18 20H34Z" fill="#b5a0ee" stroke="#6e559e" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="34" cy="69" r="4" fill="#fff" /><circle cx="70" cy="69" r="4" fill="#fff" /><circle cx="52" cy="41" r="4" fill="#fff" />
      <path d="m96 30 3 6m0-6-3 6" stroke="#4057d6" strokeWidth="2" strokeLinecap="round" />
    </>}
    {subject === "Wellbeing" && <>
      <path d="M60 84C30 64 16 48 16 32c0-11 9-19 20-19 10 0 18 6 24 15 6-9 14-15 24-15 11 0 20 8 20 19 0 16-14 32-44 52Z" fill="#ffab90" stroke="#c66a50" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M36 30c-6 2-8 8-6 13" stroke="#fff4ec" strokeWidth="4" strokeLinecap="round" />
      <path d="M38 48h12l5-9 8 18 5-9h14" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m102 66 2 5 5 1-4 3 1 5-4-3-5 3 2-5-4-3 5-1Z" fill="#ffdc71" />
    </>}
    {subject === "Letters" && <>
      <rect x="12" y="34" width="30" height="30" rx="6" fill="#ffab90" stroke="#c66a50" strokeWidth="2.5" transform="rotate(-8 27 49)" />
      <rect x="45" y="24" width="30" height="30" rx="6" fill="#9ca9ed" stroke="#4057d6" strokeWidth="2.5" />
      <rect x="78" y="36" width="30" height="30" rx="6" fill="#9fd4ae" stroke="#3f7d55" strokeWidth="2.5" transform="rotate(8 93 51)" />
      <path d="m20 58 7-18 7 18m-11-6h8" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" transform="rotate(-8 27 49)" />
      <path d="M54 30v18h6a5 5 0 0 0 0-10h-6" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M100 45a7 7 0 1 0 0 12" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(8 93 51)" />
      <path d="M22 78h76" stroke="#ffdc71" strokeWidth="4" strokeLinecap="round" />
    </>}
    {subject === "Writing" && <>
      <rect x="18" y="14" width="56" height="70" rx="6" fill="#fffaf0" stroke="#bc7c52" strokeWidth="2.5" />
      <path d="M28 30h36M28 42h36M28 54h22" stroke="#d9c7ae" strokeWidth="3" strokeLinecap="round" />
      <path d="M28 66c6-6 10 4 16-2s8-4 12 0" stroke="#4057d6" strokeWidth="2.5" strokeLinecap="round" />
      <path d="m92 18 12 12-36 36-15 4 4-15Z" fill="#ffdc71" stroke="#be8f2c" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="m86 24 12 12" stroke="#be8f2c" strokeWidth="2.5" /><path d="m92 18 12 12 4-4a6 6 0 0 0-8-8Z" fill="#ffab90" stroke="#c66a50" strokeWidth="2.5" strokeLinejoin="round" />
    </>}
    {subject === "Health" && <>
      <path d="M60 30c-8-6-30-8-34 14-4 20 10 40 22 40 6 0 8-3 12-3s6 3 12 3c12 0 26-20 22-40-4-22-26-20-34-14Z" fill="#ffab90" stroke="#c66a50" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M60 30c0-8 2-14 8-18" stroke="#8a5a3c" strokeWidth="3" strokeLinecap="round" />
      <path d="M64 22c6-10 18-10 22-6-4 8-14 10-22 6Z" fill="#9fd4ae" stroke="#3f7d55" strokeWidth="2" strokeLinejoin="round" />
      <path d="M38 46c-2 6-1 12 2 16" stroke="#fff4ec" strokeWidth="4" strokeLinecap="round" />
      <path d="m100 70 2 5 5 1-4 3 1 5-4-3-5 3 2-5-4-3 5-1Z" fill="#ffdc71" />
    </>}
    {subject === "Cultures" && <>
      <path d="M8 22c34 16 70 16 104 0" stroke="#bc7c52" strokeWidth="2.5" strokeLinecap="round" />
      {[[16, "#ffab90", "#c66a50"], [36, "#ffdc71", "#be8f2c"], [56, "#9ca9ed", "#4057d6"], [76, "#9fd4ae", "#3f7d55"], [96, "#b5a0ee", "#6a52b8"]].map(([x, fill, stroke], index) => <path key={index} d={`M${x as number} ${index === 0 || index === 4 ? 26 : 31}h14l-7 16Z`} fill={fill as string} stroke={stroke as string} strokeWidth="2" strokeLinejoin="round" />)}
      <path d="M44 86V62l16-12 16 12v24Z" fill="#fffaf0" stroke="#bc7c52" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M54 86V72h12v14" fill="#ffab90" stroke="#c66a50" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="24" cy="74" r="10" fill="#ffdc71" stroke="#be8f2c" strokeWidth="2" /><circle cx="96" cy="74" r="10" fill="#9ca9ed" stroke="#4057d6" strokeWidth="2" />
    </>}
    {subject === "Skills" && <>
      <path d="M20 42h80v38a6 6 0 0 1-6 6H26a6 6 0 0 1-6-6Z" fill="#ffab90" stroke="#c66a50" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M44 42v-8a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v8" stroke="#c66a50" strokeWidth="3" />
      <path d="M20 56h80" stroke="#c66a50" strokeWidth="2.5" /><rect x="52" y="50" width="16" height="12" rx="3" fill="#ffdc71" stroke="#be8f2c" strokeWidth="2" />
      <path d="m102 20 2 5 5 1-4 3 1 5-4-3-5 3 2-5-4-3 5-1Z" fill="#ffdc71" />
    </>}
  </svg>;
}

export type SubjectChoice = { id: string; name: string; icon?: string | null; lessons: number; topics: { slug: string; title: string; lessons: number }[] };

function Chips<T extends string>({ label, filters, field, options }: { label: string; filters: CatalogueFilters; field: "time" | "type" | "difficulty"; options: [T, string][] }) {
  const current = filters[field];
  return <div className="chip-group" role="group" aria-label={label}><span className="chip-label">{label}</span>
    <Link href={catalogueHref(filters, { [field]: null })} scroll={false} className="chip" aria-current={current === null ? "true" : undefined}>Any</Link>
    {options.map(([value, text]) => <Link key={value} href={catalogueHref(filters, { [field]: value })} scroll={false} className="chip" aria-current={current === value ? "true" : undefined}>{text}</Link>)}
  </div>;
}

const madeByLabels: Record<MadeBy, string> = { entrello: "Entrello", parents: "Parents" };
function AgeTiles({ current, href }: { current: number | null; href: (age: number | null) => string }) {
  return <nav aria-label="Choose your child's age" className="age-grid">
    <Link href={href(null)} scroll={false} className="age-tile age-all" aria-label="All ages" aria-current={current === null ? "true" : undefined}><span>All ages</span></Link>
    {ages.map((age, index) => <Link key={age} href={href(age)} scroll={false} className={`age-tile age-colour-${index % 4}`} aria-label={`Age ${age}`} aria-current={current === age ? "true" : undefined}>
      <span className="age-icon">{age}</span>{current === age && <Check className="selection-check" size={13} aria-hidden="true" />}
    </Link>)}
  </nav>;
}
function SubjectTiles({ current, subjects, href }: { current: string | null; subjects: SubjectChoice[]; href: (subject: string | null) => string }) {
  return <><nav aria-label="Choose a subject" className="subject-grid">
    <Link href={href(null)} scroll={false} className="subject-tile subject-all" aria-label="All subjects" aria-current={current === null ? "true" : undefined}>
      <span className="subject-icon"><SubjectArt subject="all" /></span><span>All subjects</span>
    </Link>
    {/* A newly added subject appears once it has a published lesson. */}
    {subjects.filter(subject => subject.lessons > 0 || current === subject.id).map(subject => <Link key={subject.id} href={href(subject.id)} scroll={false}
      className={`subject-tile subject-${artFor(subject.name, subject.icon).toLowerCase()}`} aria-label={subject.name} aria-current={current === subject.id ? "true" : undefined}>
      <span className="subject-icon"><SubjectArt subject={artFor(subject.name, subject.icon)} /></span><span>{subject.name}</span>
      {current === subject.id && <Check className="selection-check" size={15} aria-hidden="true" />}
    </Link>)}
  </nav><Link className="text-link suggest-subject-link" href="/suggest-subject">Suggest a new subject</Link></>;
}
function MadeByChoices({ current, href }: { current: MadeBy | null; href: (from: MadeBy | null) => string }) {
  const options: [MadeBy | null, string, typeof Sparkles][] = [[null, "All", Sparkles], ["entrello", "Entrello", BadgeCheck], ["parents", "Parents", Users]];
  return <nav aria-label="Made by" className="made-by-choices">{options.map(([value, label, Icon]) => <Link key={label} href={href(value)} scroll={false} className={`made-by-option made-by-${value ?? "all"}`} aria-current={current === value ? "true" : undefined}>
    <span className="made-by-icon" aria-hidden="true"><Icon size={17} /></span>{label}</Link>)}</nav>;
}

// One compact bar for lessons and paths. Each choice opens on demand, and what's chosen shows as a removable chip.
export function DiscoveryChoices({ filters, subjects }: { filters: CatalogueFilters; subjects: SubjectChoice[] }) {
  const selected = subjects.find(subject => subject.id === filters.subject), lessons = filters.view === "lessons";
  const topics = selected?.topics.filter(topic => topic.lessons > 0 || topic.slug === filters.topic) ?? [];
  const topic = topics.find(item => item.slug === filters.topic);
  const extras = [filters.topic, filters.time, filters.type, filters.difficulty].filter(Boolean).length;
  const chips: [string, Partial<CatalogueFilters>, string?][] = [];
  if (filters.q) chips.push([`“${filters.q}”`, { q: "" }, "clear-search"]);
  if (filters.age) chips.push([`Age ${filters.age}`, { age: null }]);
  if (selected) chips.push([selected.name, { subject: null }]);
  if (filters.from) chips.push([`By ${madeByLabels[filters.from]}`, { from: null }]);
  if (filters.tag) chips.push([`#${filters.tag}`, { tag: null }, "active-tag"]);
  if (lessons) {
    if (topic) chips.push([topic.title, { topic: null }]);
    if (filters.time) chips.push([timeBands[filters.time].label, { time: null }]);
    if (filters.type) chips.push([lessonTypes[filters.type], { type: null }]);
    if (filters.difficulty) chips.push([difficulties[filters.difficulty], { difficulty: null }]);
  }
  return <div className="filter-area">
    <div className="filter-bar">
      <form className="filter-search" action="/explore#lessons" method="get" role="search">
        <label htmlFor="catalogue-q" className="sr-only">Search</label>
        <Search size={18} aria-hidden="true" /><input id="catalogue-q" name="q" type="search" defaultValue={filters.q} maxLength={100} placeholder="Try “volcano” or “fractions”" autoComplete="off" />
        {filters.view === "paths" && <input type="hidden" name="view" value="paths" />}
        {(["age", "subject", "topic", "time", "type", "difficulty", "from", "tag"] as const).map(key => filters[key] ? <input key={key} type="hidden" name={key} value={String(filters[key])} /> : null)}
        <button type="submit" className="button button-primary">Search</button>
      </form>
      <div className="filter-menus">
        <FilterMenu label="Age" value={filters.age ? `${filters.age} years` : "All ages"} active={!!filters.age}><AgeTiles current={filters.age} href={age => catalogueHref(filters, { age })} /></FilterMenu>
        <FilterMenu label="Subject" value={selected?.name ?? "All subjects"} active={!!selected}><SubjectTiles current={filters.subject} subjects={subjects} href={subject => catalogueHref(filters, { subject })} /></FilterMenu>
        <FilterMenu label="Made by" value={filters.from ? madeByLabels[filters.from] : "Anyone"} active={!!filters.from} end={!lessons}><MadeByChoices current={filters.from} href={from => catalogueHref(filters, { from })} /></FilterMenu>
        {lessons && <FilterMenu label="More filters" value={extras ? `${extras} chosen` : "Time, type, level"} active={extras > 0} end>
          {selected && topics.length > 0 && <div className="chip-group topic-chips" role="group" aria-label={`Topics in ${selected.name}`}><span className="chip-label">Topic</span>
            <Link href={catalogueHref(filters, { topic: null })} scroll={false} className="chip" aria-current={filters.topic === null ? "true" : undefined}>All {selected.name}</Link>
            {topics.map(item => <Link key={item.slug} href={catalogueHref(filters, { topic: item.slug })} scroll={false} className="chip" aria-current={filters.topic === item.slug ? "true" : undefined}>{item.title} <span className="chip-count">{item.lessons}</span></Link>)}</div>}
          <Chips label="Time" filters={filters} field="time" options={Object.entries(timeBands).map(([value, band]) => [value, band.label])} />
          <Chips label="Type" filters={filters} field="type" options={Object.entries(lessonTypes)} />
          <Chips label="Difficulty" filters={filters} field="difficulty" options={Object.entries(difficulties)} />
        </FilterMenu>}
      </div>
    </div>
    {chips.length > 0 && <div className="active-filters">{chips.map(([label, changes, className]) => <Link key={label} className={`active-filter ${className ?? ""}`} href={catalogueHref(filters, changes)} scroll={false} aria-label={`Remove ${label}`}>{label}<X size={14} aria-hidden="true" /></Link>)}
      {hasFilters(filters) && <Link className="text-link" href={catalogueHref({ ...noFilters, view: filters.view })} scroll={false}>Clear all choices</Link>}</div>}
  </div>;
}
