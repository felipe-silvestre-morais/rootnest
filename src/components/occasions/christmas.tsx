// The Christmas theme's pieces, drawn for Rootnest (no third-party images). Every piece is decoration only: the
// wrapper in occasion-decor.tsx hides it from screen readers, and CSS (globals.css, "Occasion themes") places,
// animates and hides it. Motion runs only when the visitor has not asked for less, and settles within seconds.

const bulbColours = ["#d9463b", "#f2b43c", "#2f8f5b", "#4f78d8", "#e46aa5"];
// Lights hang in small swags under the menu. Enough swags for a wide screen; the strip clips what does not fit.
export function ChristmasGarland() {
  return <span className="xmas-garland">{Array.from({ length: 36 }, (_, index) =>
    <svg key={index} className="xmas-swag" viewBox="0 0 64 26" width="64" height="26">
      <path d="M0 2Q32 16 64 2" fill="none" stroke="#2f5d45" strokeWidth="1.6" strokeLinecap="round" />
      <rect x="29.5" y="8" width="5" height="4" rx="1" fill="#55606f" />
      <path className="xmas-bulb" d="M32 11c4 0 6 4 6 7.5S35.3 25 32 25s-6-3-6-6.5S28 11 32 11Z" fill={bulbColours[index % bulbColours.length]} />
      <ellipse cx="30" cy="16" rx="1.4" ry="2.4" fill="#fff" opacity=".55" />
    </svg>)}</span>;
}

// A small Santa hat that sits on the Rootnest book.
export function ChristmasHat() {
  return <svg className="xmas-hat" viewBox="0 0 40 32" width="26" height="21">
    <path d="M6 24C8 13 15 5 26 4c5 0 8 3 9 8l-4 2c-1-3-3-4-5-4-6 1-10 7-11 14Z" fill="#d23c35" />
    <path d="M26 4c5 0 8 3 9 8" fill="none" stroke="#a82b26" strokeWidth="1.2" />
    <rect x="3" y="22" width="22" height="7" rx="3.5" fill="#fffdf8" stroke="#e4e1ea" />
    <circle cx="34.5" cy="13.5" r="4" fill="#fffdf8" stroke="#e4e1ea" />
  </svg>;
}

// Two holly leaves and berries, for a picture's corner.
export function ChristmasHolly() {
  return <svg className="xmas-holly" viewBox="0 0 64 44" width="64" height="44">
    <path d="M30 26C24 14 14 8 2 10c3 3 2 6 5 8-2 2 0 5 3 6-1 3 2 5 5 4 1 3 4 3 6 1 3 2 6 0 9-3Z" fill="#2f7d51" />
    <path d="M34 26C40 14 50 8 62 10c-3 3-2 6-5 8 2 2 0 5-3 6 1 3-2 5-5 4-1 3-4 3-6 1-3 2-6 0-9-3Z" fill="#256b45" />
    <path d="M30 26C22 18 14 14 6 13M34 26c8-8 16-12 24-13" fill="none" stroke="#1d5537" strokeWidth="1.2" strokeLinecap="round" />
    <circle cx="28" cy="31" r="5" fill="#cf3b33" /><circle cx="37" cy="31" r="5" fill="#b82f2a" /><circle cx="32.5" cy="38" r="5" fill="#d9463b" />
    <circle cx="26.5" cy="29.5" r="1.3" fill="#fff" opacity=".6" /><circle cx="31" cy="36.5" r="1.3" fill="#fff" opacity=".6" />
  </svg>;
}

// Where each snowflake starts (percent across), how big it is, and when it falls. Fixed, so the server and the
// browser draw the same thing.
const flakes = [[6, 9, 0], [14, 6, 1.6], [22, 11, .7], [31, 7, 2.4], [39, 9, .3], [47, 6, 1.9], [55, 12, 1.1], [63, 7, 2.8], [71, 9, .5], [79, 6, 2.1], [86, 10, 1.4], [93, 7, .9], [18, 8, 3.2], [67, 8, 3.5]];
function Flake({ size }: { size: number }) {
  return <svg viewBox="0 0 20 20" width={size} height={size}><path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /><circle cx="10" cy="10" r="2.2" fill="#fff" /></svg>;
}
// Snow over a welcome picture, with holly in the corner. It falls once and is gone; with reduced motion a few
// flakes simply rest on the picture.
export function ChristmasBanner() {
  return <span className="xmas-banner">
    <span className="xmas-snow">{flakes.map(([left, size, delay], index) =>
      <span key={index} className="xmas-flake" style={{ left: `${left}%`, top: `${8 + (index * 37) % 70}%`, animationDelay: `${delay}s` }}><Flake size={size} /></span>)}</span>
    <ChristmasHolly />
  </span>;
}

// Along the footer: a snowman standing on its top edge (left), and a snowy hill with a tree, a star and presents
// (right).
export function ChristmasFooter() {
  return <>
    <svg className="xmas-snowman" viewBox="0 0 60 72" width="60" height="72">
      <ellipse cx="30" cy="70" rx="24" ry="3" fill="#e2e8f6" />
      <circle cx="30" cy="52" r="17" fill="#fff" stroke="#d5dcec" strokeWidth="1.5" />
      <circle cx="30" cy="27" r="12" fill="#fff" stroke="#d5dcec" strokeWidth="1.5" />
      <path d="M19 33c7 4 15 4 22 0l1 5c-3 1-5 2-6 4l-3-3c-4 1-8 0-11-1Z" fill="#d23c35" />
      <path d="M36 36l3 10 4-1-2-9Z" fill="#b82f2a" />
      <path d="M19 17h22l-3-14H22Z" fill="#2b304b" /><rect x="15" y="16" width="30" height="4" rx="2" fill="#2b304b" />
      <rect x="22" y="12" width="16" height="3" fill="#d23c35" />
      <circle cx="26" cy="25" r="1.6" fill="#2b304b" /><circle cx="34" cy="25" r="1.6" fill="#2b304b" />
      <path d="M30 28l9 2-9 1.5Z" fill="#f08a3c" />
      <circle cx="30" cy="47" r="1.6" fill="#2b304b" /><circle cx="30" cy="54" r="1.6" fill="#2b304b" /><circle cx="30" cy="61" r="1.6" fill="#2b304b" />
      <path d="M14 47 3 39M46 47l11-8" stroke="#8a5a3b" strokeWidth="2" strokeLinecap="round" />
    </svg>
    <svg className="xmas-footer" viewBox="0 0 320 80" width="320" height="80" preserveAspectRatio="xMaxYMax meet">
      <path d="M0 80c40-26 90-34 150-22 40-18 110-24 170-6v28Z" fill="#eef2fb" />
      <path d="M60 80c50-18 120-22 180-10 30-6 60-6 80-2v12Z" fill="#e2e8f6" />
      <path className="xmas-tree" d="M246 14l-15 22h8l-13 18h9l-14 18h50l-14-18h9l-13-18h8Z" fill="#2f7d51" />
      <rect x="242" y="72" width="8" height="8" fill="#8a5a3b" />
      <path className="xmas-star" d="M246 3l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8Z" fill="#f2b43c" />
      <circle cx="240" cy="34" r="2.2" fill="#d9463b" /><circle cx="252" cy="48" r="2.2" fill="#f2b43c" /><circle cx="238" cy="60" r="2.2" fill="#4f78d8" /><circle cx="256" cy="64" r="2.2" fill="#d9463b" />
      <rect x="196" y="62" width="18" height="16" rx="2" fill="#4f78d8" /><rect x="203" y="62" width="4" height="16" fill="#f2b43c" /><path d="M205 62c-6-7-10-1-4 0m4 0c6-7 10-1 4 0" fill="none" stroke="#f2b43c" strokeWidth="2" />
      <rect x="272" y="66" width="16" height="12" rx="2" fill="#d23c35" /><rect x="272" y="70" width="16" height="3" fill="#fff" /><path d="M280 66c-5-6-9-1-3 0m3 0c5-6 9-1 3 0" fill="none" stroke="#fff" strokeWidth="2" />
      <rect x="216" y="68" width="12" height="10" rx="2" fill="#2f8f5b" /><rect x="221" y="68" width="3" height="10" fill="#e46aa5" />
      <circle cx="40" cy="30" r="2" fill="#dfe5f3" /><circle cx="110" cy="18" r="1.6" fill="#dfe5f3" /><circle cx="180" cy="34" r="2" fill="#dfe5f3" /><circle cx="300" cy="22" r="1.6" fill="#dfe5f3" />
    </svg>
  </>;
}

// Strings of ornaments that hang from the lights down the left and right edges of the page.
type Hanger = { length: number; kind: "bauble" | "star" | "cane" | "bell" | "snowflake"; colour: string };
const hangers: { side: "left" | "right"; items: Hanger[] }[] = [
  { side: "left", items: [{ length: 46, kind: "bauble", colour: "#d9463b" }, { length: 96, kind: "star", colour: "#f2b43c" }, { length: 64, kind: "cane", colour: "#d23c35" }] },
  { side: "right", items: [{ length: 72, kind: "bell", colour: "#f2b43c" }, { length: 112, kind: "bauble", colour: "#2f8f5b" }, { length: 50, kind: "snowflake", colour: "#4f78d8" }] }
];
function Ornament({ kind, colour, y }: { kind: Hanger["kind"]; colour: string; y: number }) {
  switch (kind) {
    case "bauble": return <g transform={`translate(16 ${y})`}><rect x="-3" y="0" width="6" height="4" rx="1" fill="#9aa3b2" /><circle cx="0" cy="13" r="10" fill={colour} /><path d="M-9 11q9 5 18 0" stroke="#fff" strokeWidth="1.6" fill="none" opacity=".7" /><circle cx="-4" cy="9" r="2.4" fill="#fff" opacity=".6" /></g>;
    case "star": return <path transform={`translate(16 ${y + 12})`} d="M0-12 3.5-3.8 12-3.2 5.4 2.3 7.6 11 0 6.3-7.6 11-5.4 2.3-12-3.2-3.5-3.8Z" fill={colour} stroke="#d99a22" strokeWidth="1" />;
    case "cane": return <path transform={`translate(16 ${y})`} d="M4 28V7a5 5 0 0 0-10 0" fill="none" stroke={colour} strokeWidth="5" strokeLinecap="round" strokeDasharray="4 3" />;
    case "bell": return <g transform={`translate(16 ${y})`}><path d="M-10 18c2-2 2-6 2-9 0-5 4-9 8-9s8 4 8 9c0 3 0 7 2 9Z" fill={colour} stroke="#d99a22" /><circle cx="0" cy="20" r="2.6" fill="#d99a22" /><path d="M-4 0q4 4 8 0" stroke="#d23c35" strokeWidth="2" fill="none" /></g>;
    case "snowflake": return <path transform={`translate(16 ${y + 11})`} d="M0-10v20M-8.7-5l17.4 10M-8.7 5l17.4-10" stroke={colour} strokeWidth="2.4" strokeLinecap="round" />;
  }
}
export function ChristmasHangers() {
  return <>{hangers.map(group => <span key={group.side} className={`xmas-hangers is-${group.side}`}>{group.items.map((item, index) =>
    <svg key={index} className="xmas-hanger" viewBox={`0 0 32 ${item.length + 26}`} width="32" height={item.length + 26}>
      <path d={`M16 0V${item.length}`} stroke="#b9bfcc" strokeWidth="1.2" />
      <Ornament kind={item.kind} colour={item.colour} y={item.length} />
    </svg>)}</span>)}</>;
}

// The theme's card on the admin page.
export function ChristmasPreview() {
  return <svg viewBox="0 0 64 64" width="56" height="56">
    <path d="M32 8 18 30h7L14 46h9L12 58h40L41 46h9L39 30h7Z" fill="#2f7d51" />
    <path d="M32 2l2 4.3 4.7.6-3.4 3.3.8 4.6L32 12.6l-4.1 2.2.8-4.6-3.4-3.3 4.7-.6Z" fill="#f2b43c" />
    <circle cx="27" cy="30" r="2.6" fill="#d9463b" /><circle cx="37" cy="42" r="2.6" fill="#f2b43c" /><circle cx="24" cy="50" r="2.6" fill="#4f78d8" /><circle cx="41" cy="54" r="2.6" fill="#d9463b" />
  </svg>;
}
