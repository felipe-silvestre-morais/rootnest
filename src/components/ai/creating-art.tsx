// A printable page being drawn while the AI works: lines and a picture sketch themselves in, a pencil moves along,
// sparkles twinkle. Decorative only; it holds still when the visitor prefers reduced motion.
export function CreatingArt({active}:{active:boolean}){
  return <div className={`creating-art${active?' is-active':''}`} aria-hidden="true">
    <svg viewBox="0 0 220 200" width="220" height="200">
      <ellipse className="creating-shadow" cx="110" cy="186" rx="62" ry="7"/>
      <g className="creating-sheet">
        <rect x="58" y="22" width="104" height="146" rx="10" fill="#fff" stroke="#d9d6ef" strokeWidth="2"/>
        <rect className="creating-draw d1" x="72" y="36" width="76" height="12" rx="6" fill="none" stroke="#4057d6" strokeWidth="4" pathLength="1"/>
        <circle className="creating-draw d2" cx="96" cy="82" r="18" fill="none" stroke="#e99c68" strokeWidth="5" pathLength="1"/>
        <path className="creating-draw d3" d="M122 98 L134 70 L146 98 Z" fill="none" stroke="#3aa57a" strokeWidth="4" strokeLinejoin="round" pathLength="1"/>
        <path className="creating-draw d4" d="M72 118 H148" fill="none" stroke="#c8c5e3" strokeWidth="4" strokeLinecap="round" pathLength="1"/>
        <path className="creating-draw d5" d="M72 132 H136" fill="none" stroke="#c8c5e3" strokeWidth="4" strokeLinecap="round" pathLength="1"/>
        <path className="creating-draw d6" d="M72 146 H124" fill="none" stroke="#c8c5e3" strokeWidth="4" strokeLinecap="round" pathLength="1"/>
      </g>
      <g className="creating-pencil">
        <g transform="rotate(35)">
          <rect x="-4" y="-34" width="8" height="28" rx="2" fill="#f3c445"/>
          <rect x="-4" y="-38" width="8" height="5" rx="1.5" fill="#e48aa0"/>
          <path d="M-4 -6 L4 -6 L0 3 Z" fill="#f2dcb4"/>
          <path d="M-1.4 0 L1.4 0 L0 3 Z" fill="#2b304b"/>
        </g>
      </g>
      <path className="creating-spark s1" d="M40 46 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#8670bd"/>
      <path className="creating-spark s2" d="M182 38 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" fill="#4057d6"/>
      <path className="creating-spark s3" d="M178 132 l2.5 7 7 2.5 -7 2.5 -2.5 7 -2.5 -7 -7 -2.5 7 -2.5z" fill="#e99c68"/>
    </svg>
  </div>;
}
