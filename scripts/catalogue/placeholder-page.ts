import sharp from 'sharp';

// One wordless A4 worksheet (150 dpi) shared by every seeded page until real artwork arrives.
export const placeholderAlt=(title:string)=>`Placeholder artwork for “${title}”: a blank worksheet with a drawing frame of a sunny hillside and writing lines. The illustrated page will replace it.`;
export function placeholderSvg(){
  const lines=Array.from({length:6},(_,i)=>{const y=1200+i*78;return `<line x1="150" y1="${y}" x2="1090" y2="${y}" stroke="#c9c7db" stroke-width="4" stroke-linecap="round"/><line x1="150" y1="${y-34}" x2="1090" y2="${y-34}" stroke="#e6e5ef" stroke-width="3" stroke-dasharray="6 14" stroke-linecap="round"/>`;}).join('');
  const rays=Array.from({length:10},(_,i)=>{const a=i*Math.PI/5,x1=900+Math.cos(a)*120,y1=430+Math.sin(a)*120,x2=900+Math.cos(a)*165,y2=430+Math.sin(a)*165;return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#f2b632" stroke-width="14" stroke-linecap="round"/>`;}).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
  <rect width="1240" height="1754" fill="#fdfcfa"/>
  <rect x="60" y="60" width="1120" height="1634" rx="48" fill="none" stroke="#eae4ff" stroke-width="10"/>
  <rect x="120" y="120" width="1000" height="96" rx="28" fill="#eae4ff"/>
  <line x1="170" y1="182" x2="620" y2="182" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
  <line x1="700" y1="182" x2="1070" y2="182" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
  <rect x="120" y="270" width="1000" height="780" rx="40" fill="#fff" stroke="#2b304b" stroke-width="6" stroke-dasharray="22 18"/>
  <clipPath id="frame"><rect x="123" y="273" width="994" height="774" rx="37"/></clipPath>
  <g clip-path="url(#frame)">
    <rect x="120" y="270" width="1000" height="780" fill="#f3f6ff"/>
    ${rays}<circle cx="900" cy="430" r="95" fill="#ffe596" stroke="#f2b632" stroke-width="8"/>
    <path d="M290 420c0-45 60-70 95-40 25-50 115-40 125 15 50 0 70 60 25 80H310c-45 0-55-55-20-55z" fill="#fff" stroke="#c9c7db" stroke-width="6"/>
    <path d="M100 900C300 720 480 720 680 880S1000 980 1150 820V1060H100z" fill="#ffded1"/>
    <path d="M100 980C320 860 560 860 760 960S1040 1010 1150 940V1060H100z" fill="#eae4ff"/>
    <rect x="356" y="700" width="34" height="150" rx="12" fill="#955d48"/>
    <circle cx="373" cy="655" r="95" fill="#4057d6" opacity="0.85"/><circle cx="318" cy="700" r="55" fill="#4057d6" opacity="0.7"/><circle cx="430" cy="705" r="52" fill="#4057d6" opacity="0.7"/>
  </g>
  ${lines}
  <path d="M1010 1600l14 30 33 4-24 23 6 33-29-16-29 16 6-33-24-23 33-4z" fill="#ffe596" stroke="#f2b632" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="190" cy="1620" r="22" fill="#ffded1"/><circle cx="250" cy="1620" r="14" fill="#eae4ff"/>
</svg>`;
}
export async function placeholderPng(){return sharp(Buffer.from(placeholderSvg())).png({compressionLevel:9}).toBuffer();}
