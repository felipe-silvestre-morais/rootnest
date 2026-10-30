import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

type Variant = "primary" | "secondary";
export function Button({ className = "", variant = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={`button button-${variant} ${className}`} {...props} />;
}
export function ButtonLink({ className = "", variant = "primary", ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`button button-${variant} ${className}`} {...props} />;
}
