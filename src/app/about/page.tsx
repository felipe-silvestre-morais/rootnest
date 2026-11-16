import type { Metadata } from "next";
import { AboutPage } from "@/components/about-page";

const description = "Why Entrello exists: to support parents in teaching their own children aged 3–13, with time together, printable lessons and guidance for every step.";

export const metadata: Metadata = {
  title: "About us",
  description,
  alternates: { canonical: "/about" },
  openGraph: { title: "About Entrello", description, type: "website" },
};

export default function About() {
  return <AboutPage />;
}
