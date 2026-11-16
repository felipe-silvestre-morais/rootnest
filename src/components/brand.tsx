import Link from "next/link";
import { OccasionDecor } from "./occasions/occasion-decor";

export function BrandMark({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M5 12c6-3 11-2 15 1 4-3 9-4 15-1v20c-6-2-11-2-15 1-4-3-9-3-15-1Z" fill="#ffe596" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" /><path d="M20 14v18" stroke="currentColor" strokeWidth="2" /><path d="m20 2 1 4m8-2-3 3m-15-3 3 3" stroke="#e99c68" strokeWidth="2" strokeLinecap="round" /></svg>;
}

export function Brand() {
  return <Link href="/" className="brand" aria-label="Entrello home">
    <span className="brand-symbol"><BrandMark size={38} /><OccasionDecor slot="logo" /></span>
    <span>entrello<span className="brand-dot">.</span></span>
  </Link>;
}
