// Hand-drawn illustrations for the About page, in the same style as learning-art.tsx. All decorative.

/** The phone goes down, the book opens, and something starts to grow. */
export function PhoneDownArt() {
  return <svg className="about-art" viewBox="0 0 420 300" fill="none" aria-hidden="true">
    <path d="M40 170C20 100 80 40 170 46c70-36 170-10 200 50 40 60 20 140-60 160-90 30-250 20-270-86Z" fill="#efeafd" />
    <circle cx="356" cy="64" r="20" fill="#ffe596" />
    <path d="m356 32 1-8m24 18 6-5m-1 27 9 1m-63-24-5-6" stroke="#c99c42" strokeWidth="3" strokeLinecap="round" />
    <path d="M140 84l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill="#ffd166" />
    <path d="M30 248h360" stroke="#e3cfb2" strokeWidth="7" strokeLinecap="round" />
    <g stroke="#46466a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {/* The phone, face down and fast asleep. */}
      <path d="M46 244 64 222h96l-16 22Z" fill="#5b5f82" />
      <path d="M46 244h98v-2" />
      <circle cx="80" cy="231" r="4" fill="#8b8fb0" />
      <path d="M82 182h12l-12 13h12M104 160h9l-9 10h9" stroke="#8b7bb8" strokeWidth="2.5" />
      {/* The open book, a little volcano on its page. */}
      <path d="M172 240c30-12 62-12 90 2 28-14 60-14 92-2v6H172Z" fill="#8295d9" />
      <path d="M262 236c-24-12-58-12-86-2v-82c28-10 62-10 86 2Z" fill="#fffdf7" />
      <path d="M262 236c24-12 58-12 88-2v-82c-30-10-64-10-88 2Z" fill="#fffdf7" />
      <path d="M192 172c18-5 36-5 52 0m-52 16c18-5 36-5 52 0m-52 16c14-4 28-4 40 0" stroke="#c9c3e3" strokeWidth="3" />
      <path d="m284 214 22-36 22 36Z" fill="#de987c" />
      <path d="m300 186 6-8 6 8c-4 3-8 3-12 0Z" fill="#ffd166" stroke="none" />
      {/* Something new, growing from the middle of the book. */}
      <path d="M262 154v-40m0 16c-20 1-27-9-26-20 16-1 25 7 26 20Zm0-7c-1-18 9-28 22-28 1 14-7 25-22 28Z" fill="#93b994" stroke="#51765f" />
    </g>
    <path d="M318 98c-7-10-21-1-15 9l15 14 13-15c5-11-9-18-13-8Z" fill="#f2a38c" />
  </svg>;
}

/** Mission: a watering can giving a seedling what it needs to grow. */
export function MissionArt() {
  return <svg className="about-art" viewBox="0 0 260 190" fill="none" aria-hidden="true">
    <path d="M24 150c-6-52 40-100 104-104 70-4 120 36 112 92-6 40-62 46-114 44-56-2-98-2-102-32Z" fill="#ffe9a8" />
    <g stroke="#46466a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M48 60c0-28 50-28 50 0" fill="none" strokeWidth="5" />
      <path d="m104 80 44-30 7 9-44 32Z" fill="#8295d9" />
      <path d="m146 44 14-4 4 14-9 5Z" fill="#a6b3ea" />
      <rect x="34" y="58" width="76" height="58" rx="12" fill="#8295d9" />
      <path d="M46 76h28" stroke="#c4ccf4" strokeWidth="4" />
      <path d="M164 74c-4 6-4 10 0 12 4-2 4-6 0-12Zm-4 24c-4 6-4 10 0 12 4-2 4-6 0-12Zm20-12c-4 6-4 10 0 12 4-2 4-6 0-12Z" fill="#a1bffa" strokeWidth="1.5" />
      <path d="m166 140 6 34h38l6-34Z" fill="#de987c" />
      <rect x="160" y="132" width="62" height="11" rx="3" fill="#eaaa8c" />
      <path d="M191 132v-28m0 12c-17 1-23-8-22-18 13-1 21 6 22 18Zm0-6c-1-15 7-23 19-23 1 12-6 21-19 23Z" fill="#93b994" stroke="#51765f" />
    </g>
    <path d="m218 58 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#f4cc62" />
  </svg>;
}

/** Vision: a family tree with deep roots and a nest held safe in its branches. */
export function VisionArt() {
  return <svg className="about-art" viewBox="0 0 260 190" fill="none" aria-hidden="true">
    <path d="M26 128C14 72 64 22 132 20c72-2 116 44 104 100-8 36-60 50-110 48-52-2-92-10-100-40Z" fill="#dcebd6" />
    <g stroke="#46466a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M40 146h180" stroke="#b38d6e" strokeWidth="4" />
      {/* Roots reach down and hold on. */}
      <path d="M130 146c-4 12-16 20-32 24m32-24c2 14 14 22 30 26m-30-26c0 12-2 22-6 32m-10-30c-10 6-24 8-36 6m56-6c10 6 22 8 34 6" stroke="#b38d6e" strokeWidth="3" />
      <path d="M122 146c4-24 4-48 0-70h16c-4 22-4 46 0 70Z" fill="#c79c78" />
      <path d="M130 96c-14-6-24-16-30-30m30 18c10-8 22-12 34-12" stroke="#a07a5a" strokeWidth="4" />
      <path d="M84 84c-24-2-34-28-16-42 0-22 26-32 42-20 12-20 44-18 54 4 22-4 38 18 28 38 14 16 0 40-20 36-12 14-40 14-52 2-12 8-30 2-36-18Z" fill="#a7cfa0" stroke="#51765f" />
      {/* The nest, with a grown-up bird and a little one. */}
      <path d="M140 84c2 16 40 16 44 0Z" fill="#d9a866" />
      <path d="M144 88c10 4 26 4 36 0" stroke="#a07a40" strokeWidth="1.8" />
      <circle cx="152" cy="76" r="9" fill="#8295d9" />
      <path d="m143 75-6 2 6 3" fill="#ffd166" />
      <circle cx="172" cy="80" r="6" fill="#ffe08a" />
      <path d="m178 79 5 1-5 3" fill="#ec9a6a" />
    </g>
    <circle cx="150" cy="74" r="1.6" fill="#2b304b" /><circle cx="173" cy="78" r="1.3" fill="#2b304b" />
    <path d="M212 40c-5-7-15-1-10 6l10 9 9-10c4-8-6-13-9-5Z" fill="#f2a38c" />
  </svg>;
}
