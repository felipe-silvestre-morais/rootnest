import { BookHeart, Route } from "lucide-react";
import { ButtonLink } from "./ui/button";

export function EmptyState({ kind }: { kind: "library" | "plan" }) {
  const library = kind === "library";
  const Icon = library ? BookHeart : Route;
  return <section className="container empty-page">
    <span className="section-kicker">{library ? "My Library" : "My Plan"}</span>
    <div className="empty-illustration"><Icon size={64} strokeWidth={1.4} aria-hidden="true" /><span className="empty-star">✦</span></div>
    <h1>{library ? "A home for your favourites" : "A little learning, at your pace"}</h1>
    <p>{library ? "A place to return to the lessons and learning paths you love. For now, take a look around and see what sparks your curiosity." : "Learning together doesn't need a busy timetable. Start with an interest, try a small activity, and see where it takes you."}</p>
    <ButtonLink href="/explore">Explore lessons</ButtonLink>
    <div className="availability-note"><strong>{library ? "Your personal library is on its way." : "Personal learning plans are on their way."}</strong><p>{library ? "You can create your parent account now. Saving lessons will follow with the personal library." : "Child profiles, learning paths and completion tracking will follow in a later release."}</p></div>
  </section>;
}
