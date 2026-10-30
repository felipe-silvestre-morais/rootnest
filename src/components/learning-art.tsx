import type { LessonExample } from "@/features/discovery/types";

export function LearningArt({ theme, className = "" }: { theme: LessonExample["theme"]; className?: string }) {
  return <svg className={`learning-art ${className}`} viewBox="0 0 360 240" fill="none" aria-hidden="true">
    {theme === "world" && <>
      <circle cx="180" cy="119" r="83" fill="#a1bffa" stroke="#505b9a" strokeWidth="2" />
      <ellipse cx="180" cy="119" rx="40" ry="83" stroke="#e6f0ec" strokeWidth="2" />
      <path d="M99 119h162M113 74c44 21 89 21 134 0M113 164c44-21 89-21 134 0" stroke="#e6f0ec" strokeWidth="2" />
      <path d="m134 56 35 7 10 19-18 21-20-5-11 16-22-10 3-27Zm49 64 27-15 26 14 8 26-26 24-12 29-23-18 8-26-14-13Z" fill="#ffdf93" stroke="#505b9a" strokeWidth="2" strokeLinejoin="round" />
      <path d="m284 45 5 11 12 2-9 8 2 13-10-6-12 6 3-13-9-8 13-2Z" fill="#f4cc62" />
      <circle cx="74" cy="168" r="6" fill="#ed9c7e" /><path d="m272 185 13 13m0-13-13 13" stroke="#505b9a" strokeWidth="3" strokeLinecap="round" />
    </>}
    {theme === "shapes" && <>
      <rect x="52" y="65" width="88" height="88" rx="8" fill="#e49779" stroke="#724d40" strokeWidth="2" transform="rotate(-9 96 109)" />
      <path d="m243 42 66 112H177Z" fill="#e8c85e" stroke="#816e31" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="187" cy="163" r="52" fill="#afa0e6" stroke="#535b90" strokeWidth="2" />
      <path d="M77 183c10 8 17 9 28 2m182 9 6 6m-6 0 6-6" stroke="#535b90" strokeWidth="3" strokeLinecap="round" />
    </>}
    {theme === "nature" && <>
      <circle cx="272" cy="62" r="25" fill="#f4cc62" />
      <path d="M39 194 123 78l87 116Z" fill="#a7cfc7" stroke="#535b90" strokeWidth="2" strokeLinejoin="round" />
      <path d="m166 194 69-83 84 83Z" fill="#d6c5f1" stroke="#535b90" strokeWidth="2" strokeLinejoin="round" />
      <path d="m102 107 21-29 23 31-18-6-10 7Z" fill="#fbf9f3" />
      <path d="M40 194h280M71 208c30-12 45 12 75 0s45 12 75 0 45 12 75 0" stroke="#6a97b1" strokeWidth="5" strokeLinecap="round" />
      <path d="M74 58c7-9 15-9 22 0 7-9 15-9 22 0" stroke="#535b90" strokeWidth="2" strokeLinecap="round" />
    </>}
    {theme === "numbers" && <>
      {[70, 145, 220].map((x, i) => <g key={x} transform={`translate(${x} ${i % 2 ? 98 : 64}) rotate(${i % 2 ? 7 : -6})`}>
        <rect width="68" height="90" rx="10" fill={i === 1 ? "#a6adee" : "#f4cc62"} stroke="#535b90" strokeWidth="2" />
        <text x="34" y="62" textAnchor="middle" fill="#343953" fontSize="48" fontFamily="sans-serif" fontWeight="600">{[2, 4, 6][i]}</text>
      </g>)}
      <path d="M80 194h180m-10-7 10 7-10 7" stroke="#535b90" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>}
    {theme === "fractions" && <>
      <circle cx="133" cy="116" r="70" fill="#f4cc62" stroke="#816e31" strokeWidth="2" />
      <path d="M133 46v140m-70-70h140" stroke="#fbf9f3" strokeWidth="5" />
      <path d="M133 46a70 70 0 0 1 70 70h-70Z" fill="#d98765" stroke="#fbf9f3" strokeWidth="5" />
      <path d="M243 93h49m-49 12h49" stroke="#535b90" strokeWidth="3" />
      <text x="267" y="78" textAnchor="middle" fill="#343953" fontSize="42" fontFamily="sans-serif">1</text>
      <text x="267" y="153" textAnchor="middle" fill="#343953" fontSize="42" fontFamily="sans-serif">4</text>
      <path d="m85 209 7 7m-7 0 7-7" stroke="#816e31" strokeWidth="2" />
    </>}
    {theme === "map" && <>
      <path d="m48 66 88-20 88 23 88-20v147l-88 20-88-23-88 20Z" fill="#f4eee0" stroke="#666a9e" strokeWidth="2" strokeLinejoin="round" />
      <path d="M136 46v147m88-124v147" stroke="#c1b8df" strokeWidth="2" />
      <path d="M61 166c44-40 48-12 78-34s36-50 66-45 42 41 91 29" stroke="#7da9bb" strokeWidth="14" />
      <path d="m73 109 23-25 23 25Zm165 70 22-35 22 35Z" fill="#a6adee" />
      <circle cx="277" cy="83" r="17" fill="#f4cc62" /><circle cx="160" cy="164" r="8" fill="#d98765" />
    </>}
  </svg>;
}

export function HeroArt() {
  return <div className="hero-art" aria-hidden="true">
    <svg viewBox="0 0 500 380" fill="none">
      {/* A shared discovery: a parent and child tending their first seedling. */}
      <path d="M57 207C29 140 70 62 157 51c68-48 161-23 194 18 82-5 128 63 109 137 22 76-45 120-136 116-103 32-249 1-267-115Z" fill="#e2dbfa" />
      <circle cx="395" cy="71" r="25" fill="#ffe596" />
      <path d="m395 31 1-9m30 23 7-6m-2 33 10 1m-77-27-6-7" stroke="#c99c42" strokeWidth="3" strokeLinecap="round" />
      <path d="M76 309c38-18 82-22 125-14 60-21 147-11 219 13-61 30-273 36-344 1Z" fill="#cfc4ed" />
      <g stroke="#46466a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        {/* The parent's arm curves behind the child. */}
        <path d="M179 177c46-9 80 6 110 42l41 35-21 22-53-34-55-22Z" fill="#8295d9" />
        <path d="M137 174c-32 5-50 34-52 78l-4 42h140l-6-59c-3-40-27-66-56-63Z" fill="#8295d9" />
        <path d="m142 153-2 28c7 12 22 14 32 3l-5-29" fill="#dca181" />
        {/* A soft, rounded profile, looking towards the child. */}
        <path d="M114 102c-3-35 25-57 55-45 30 4 42 35 33 61l8 14-13 5c-7 26-27 40-49 30-28-9-40-34-34-65Z" fill="#e8b293" />
        <path d="M113 125c-13-12-19-33-11-53 8-24 33-38 59-31 24-7 47 7 49 30 1 15-8 23-24 22-20-2-24-15-30-21-1 23-12 34-26 37l-2 20Z" fill="#514453" />
        <path d="M129 121c-10-14-23-4-15 9 3 5 8 7 13 6" fill="#e8b293" />
        <path d="m182 115 3 2m-15 26c6 5 12 4 17-1" />
        <ellipse cx="184" cy="131" rx="8" ry="4" fill="#d78e7c" stroke="none" />
        {/* The child leans into the discovery. */}
        <path d="M298 215c-26 1-44 24-46 53l-1 26h100l-4-35c-3-26-19-46-42-44Z" fill="#ffe08a" />
        <path d="m292 201-1 19c7 8 17 8 24 0l-1-21" fill="#edbd9a" />
        <path d="M267 160c2-25 25-39 49-30 25 9 33 35 23 57-9 21-33 29-53 18-17-9-24-27-19-45Z" fill="#f2c6a6" />
        <path d="M268 177c-17-12-16-36-6-49 8-11 20-17 33-13 7-13 29-10 34 4 22 1 29 22 15 37-14-1-29-11-35-24-5 16-22 24-38 24Z" fill="#79513f" />
        <path d="M333 171c8-10 18-1 10 10l-7 3" fill="#f2c6a6" />
        <path d="m281 171 2 1m26 5 2 1m-24 12c5 6 12 7 18 2" />
        <ellipse cx="276" cy="184" rx="7" ry="4" fill="#e7a18a" stroke="none" />
        {/* Their hands meet beside a small pot. */}
        <path d="M112 223c-4 20 6 46 24 53l54 13 7-18-45-18-6-29" fill="#8295d9" />
        <path d="m189 271 15-1c9-4 18 0 17 6l-9 2 15 5c7 3 3 11-4 11l-31-5" fill="#e8b293" />
        <path d="M331 246c5 15-3 30-20 35l-28 6-6-15 25-10 4-17" fill="#ffe08a" />
        <path d="m280 272-13-4c-7-3-13 2-9 7l6 4-13 2c-6 2-4 9 3 10l28-4" fill="#f2c6a6" />
        {/* A magnifying glass held up to the new leaves. */}
        <path d="m273 246-15-29" stroke="#79513f" strokeWidth="9" />
        <circle cx="246" cy="194" r="27" fill="#eef8f2" fillOpacity=".7" />
        <circle cx="246" cy="194" r="21" stroke="#8c9eae" strokeWidth="1.5" />
        <path d="m232 187 6-7" stroke="#fff" strokeWidth="4" />
        <path d="m272 242-6-6c-7-4-13 0-9 6l9 10 9-1" fill="#f2c6a6" />
        {/* The table and the seedling are the shared focal point. */}
        <path d="M66 296h362v13H66Z" fill="#f5dbb3" />
        <path d="m89 310-5 39m319-39 5 39" stroke="#b38d6e" strokeWidth="9" />
        <path d="m219 266 6 29h34l6-29" fill="#de987c" />
        <rect x="215" y="259" width="54" height="10" rx="3" fill="#eaaa8c" />
        <path d="M242 258v-35m0 17c-22 1-29-10-28-22 17-1 27 7 28 22Zm0-8c-1-20 9-30 24-30 1 15-8 27-24 30Z" fill="#93b994" stroke="#51765f" />
        <path d="m229 286 3 1m19-1 3-1" stroke="#b16b57" />
        {/* An open lesson, ready to explore together. */}
        <path d="m114 283 35-7 30 9 31-9 31 10-33 9-29-5-29 4Z" fill="#fffdf7" />
        <path d="m179 285 1 5m-37-7 17 3m36-2 12-3" stroke="#a6a2c4" strokeWidth="2" />
      </g>
      <path d="M365 202c-8-10-22-1-15 9l16 15 13-16c6-11-9-19-14-8Z" fill="#dc987f" />
      <path d="M78 191c-5-12 0-27 13-34m-7 33c-1-13 6-21 18-22" stroke="#93b994" strokeWidth="3" strokeLinecap="round" />
    </svg>
    <span className="art-caption">“Look what we grew!”</span>
  </div>;
}
