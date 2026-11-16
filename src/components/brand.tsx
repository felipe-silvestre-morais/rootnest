import Link from "next/link";
import { OccasionDecor } from "./occasions/occasion-decor";
import { ICON_COLOURS, ICON_GRID, ICON_PATHS } from "@/config/brand-icon";

export function BrandMark({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox={`0 0 ${ICON_GRID} ${ICON_GRID}`} aria-hidden="true"><path d={ICON_PATHS.parent} fill={ICON_COLOURS.parent} /><path d={ICON_PATHS.child} fill={ICON_COLOURS.child} /></svg>;
}

export function Brand() {
  return <Link href="/" className="brand" aria-label="Entrello home">
    <span className="brand-symbol"><BrandMark size={38} /><OccasionDecor slot="logo" /></span>
    <span>entrello<span className="brand-dot">.</span></span>
  </Link>;
}
