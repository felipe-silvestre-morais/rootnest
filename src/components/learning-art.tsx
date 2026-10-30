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
  return <div className="hero-art" aria-hidden="true"><svg viewBox="0 0 500 350" fill="none">
    <path d="M59 207C16 127 112 28 220 43c82-49 219 2 225 99 68 85-38 173-149 151C181 334 77 299 59 207Z" fill="#e2dbfa" />
    <path d="m74 87-5-11m20-3 1-13m-31 45-12-4" stroke="#dbab42" strokeWidth="4" strokeLinecap="round" />
    <circle cx="113" cy="118" r="43" fill="#ffda78" />
    <circle cx="101" cy="116" r="3" fill="#4b4050" /><circle cx="122" cy="116" r="3" fill="#4b4050" /><path d="M102 128q10 10 20-1" stroke="#4b4050" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M172 72c-2-13 13-19 21-10 8-19 31-15 35 3 21-5 25 15 9 18h-55c-11 0-16-5-10-11Z" fill="#fff" />
    <path d="m346 60 7 14 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2Z" fill="#ffb49d" stroke="#c36f60" strokeWidth="2" strokeLinejoin="round" />
    <g transform="rotate(-9 242 220)">
      <path d="M115 163c43-14 80-7 122 12 42-19 79-26 122-12v132c-44-13-83-5-122 13-39-18-78-26-122-13Z" fill="#6e83e4" stroke="#4254ad" strokeWidth="3" strokeLinejoin="round" />
      <path d="M126 153c41-9 76-3 111 14 35-17 70-23 111-14v130c-41-10-78-3-111 13-33-16-70-23-111-13Z" fill="#fffefa" stroke="#4254ad" strokeWidth="3" strokeLinejoin="round" />
      <path d="M237 168v126" stroke="#4254ad" strokeWidth="3" />
      <circle cx="164" cy="210" r="4" fill="#4254ad" /><circle cx="194" cy="213" r="4" fill="#4254ad" />
      <path d="M168 228q12 11 23 0" stroke="#4254ad" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="151" cy="223" rx="8" ry="4" fill="#ffd4c4" /><ellipse cx="207" cy="226" rx="8" ry="4" fill="#ffd4c4" />
      <path d="m263 194 18-4m-18 21 59-10m-59 29 44-6m-44 25 57-8" stroke="#c8c5ec" strokeWidth="5" strokeLinecap="round" />
      <path d="M144 255h59" stroke="#ffe18e" strokeWidth="8" strokeLinecap="round" />
      <path d="m269 281 1 35 14-8 12 4-2-38" fill="#ffac91" stroke="#c36f60" strokeWidth="2" strokeLinejoin="round" />
    </g>
    <g transform="rotate(23 392 175)"><path d="M377 198c-4-30 0-59 15-79 16 20 20 49 15 79Z" fill="#fffefa" stroke="#5c5797" strokeWidth="3" /><path d="m376 172-15 22 17-4m29-18 15 22-17-4" fill="#ffac91" stroke="#5c5797" strokeWidth="3" strokeLinejoin="round" /><circle cx="392" cy="155" r="9" fill="#a5c9f4" stroke="#5c5797" strokeWidth="2" /><path d="m382 201 10 23 10-23" fill="#ffdc71" stroke="#c69636" strokeWidth="2" strokeLinejoin="round" /></g>
    <path d="M69 246c14-13 32-11 35 4 2 11-10 20-23 13" stroke="#e29a7e" strokeWidth="3" strokeLinecap="round" />
    <path d="m422 268 4 10 11 1-8 7 2 11-9-6-9 6 2-11-8-7 11-1Z" fill="#ffda78" />
    <path d="m299 112 5 6m0-6-5 6m-87 21 5 6m0-6-5 6" stroke="#8471be" strokeWidth="3" strokeLinecap="round" />
    <circle cx="55" cy="171" r="5" fill="#a3bfee" /><circle cx="460" cy="209" r="5" fill="#edaa94" />
  </svg><span className="art-caption">A world of “I did it!” awaits.</span></div>;
}

