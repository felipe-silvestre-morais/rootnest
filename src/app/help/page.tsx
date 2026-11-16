import { BookOpen, Printer, Heart } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
export const metadata = { title: "How it works" };
export default function HelpPage() {
  return <article className="container prose-page"><span className="section-kicker">Learning starts together</span><h1>A little guidance.<br />A lot of possibility.</h1><p className="lead">Entrello helps parents find thoughtful, printable learning activities for children aged 3–13. Every lesson is checked by an editor before it appears.</p>
    <section><h2><BookOpen aria-hidden="true" /> Find a spark</h2><p>Start with your child&apos;s age or an interest. Each lesson shows what you&apos;ll explore, how long it may take and what to have ready. Age ranges are a guide; you know your child best.</p></section>
    <section><h2><Printer aria-hidden="true" /> Make it hands-on</h2><p>Each lesson is one or two A4 pages. Download the PDF and print at actual size; for two pages, print double-sided and flip on the long edge. On a phone, open the PDF and choose Share, then Print. The parent guide with answers is a separate download, so the answers stay with you. Younger children learn through conversation, movement and play.</p></section>
    <section><h2><Heart aria-hidden="true" /> Learn side by side</h2><p>You don&apos;t need to be a teacher. Make a little space to explore together and follow the questions that come up.</p></section>
    <div className="availability-note"><strong>Entrello is growing.</strong><p>New reviewed lessons are added regularly. You can explore ordered learning paths and save lessons or paths in My Library. You can also put lessons on your calendar in My Plan. AI creation for parents will arrive in a later release. Optional lesson audio is planned for after the MVP.</p></div>
    <ButtonLink href="/explore">Explore lessons</ButtonLink>
  </article>;
}
