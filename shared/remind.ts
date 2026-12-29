import { dayText } from "./dates.ts";
import { needsBooking, waitingFor } from "./rules.ts";
import { datesLeft, isOver } from "./when.ts";
import type { Item, Person, Stay, TripView } from "./types.ts";

/** What someone still has to do, as a planner sees it. A house nobody can turn down anymore isn't asked about. */
export function waitingOn(trip: Pick<TripView, "stays" | "endsOn" | "dates">, p: Person, today: string): { dates: number; wants: boolean; stays: Stay[]; questions: number } {
  if (isOver(trip, today)) return { dates: 0, wants: false, stays: [], questions: 0 };
  return { dates: datesLeft(trip, p.id).length, wants: !p.wants, stays: waitingFor(trip.stays, p).filter((s) => !s.checkIn || s.checkIn > today), questions: p.unanswered ?? 0 };
}
export const isWaiting = (w: ReturnType<typeof waitingOn>) => w.dates > 0 || w.wants || w.stays.length > 0 || w.questions > 0;
export const waitingLines = (w: ReturnType<typeof waitingOn>): string[] => [
  w.dates ? "Which dates work" : "",
  w.stays.length ? `${w.stays.length} ${w.stays.length === 1 ? "place" : "places"} to stay to look at` : "",
  w.questions ? `${w.questions} ${w.questions === 1 ? "question" : "questions"} to answer` : "",
  w.wants ? "What they want in a place to stay" : "",
].filter(Boolean);

/** A text from the planner, to change or send as it is. */
export function reminder(trip: Pick<TripView, "stays" | "endsOn" | "dates">, p: Person, today: string, link?: string): string {
  const w = waitingOn(trip, p, today);
  const what = [
    w.dates ? "say which dates work for you" : "",
    w.wants ? "say what you'd like in a place to stay" : "",
    w.stays.length ? `look at ${w.stays.length === 1 ? w.stays[0].title : `${w.stays.length} places to stay`}` : "",
    w.questions ? `answer ${w.questions === 1 ? "a quick question" : `${w.questions} quick questions`}` : "",
  ].filter(Boolean);
  const list = what.length < 3 ? what.join(" and ") : `${what.slice(0, -1).join(", ")} and ${what.at(-1)}`;
  const by = [...w.stays.map((s) => s.answerBy), w.dates ? trip.dates.answerBy : null].filter((d): d is string => !!d && d >= today).sort()[0];
  return `Hi ${p.name}! When you get a chance, could you open our trip and ${list}?${by ? ` I'm hoping to have everyone's answers by ${dayText(by)}.` : ""}${link ? ` This is your link: ${link}` : ""}`;
}

/** Everything still to book, soonest first. */
export const toBook = (items: Item[]): Item[] => items.filter(needsBooking).sort((a, b) => (a.bookBy ?? a.day ?? "9999").localeCompare(b.bookBy ?? b.day ?? "9999"));
