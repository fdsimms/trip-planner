import { dayText } from "./dates.ts";
import { choosingPlaces, needsBooking, waitingFor } from "./rules.ts";
import { datesLeft, isOver } from "./when.ts";
import { isAsked, myQuestions } from "./asked.ts";
import type { Item, Person, Stay, TripView } from "./types.ts";

type Asking = Pick<TripView, "stays" | "items" | "startsOn" | "endsOn" | "dates" | "questions" | "people" | "me">;
export interface Waiting { dates: number; wants: boolean; stays: Stay[]; questions: number }
/**
 * What someone still has to do. A house nobody can turn down anymore isn't asked about. Whoever is looking is asked for whatever they haven't
 * answered themselves. About anyone else, it's what has no answer at all, so what a planner answered for them is dealt with.
 */
export function waitingOn(trip: Asking, p: Person, today: string): Waiting {
  if (isOver(trip, today) || !isAsked(p)) return { dates: 0, wants: false, stays: [], questions: 0 };
  const own = p.id === trip.me;
  return { dates: datesLeft(trip, p).length, wants: choosingPlaces(trip) && (!p.wants || (own && !!p.wantsBy)), stays: waitingFor(trip.stays, p, own).filter((s) => !s.checkIn || s.checkIn > today), questions: own ? myQuestions(trip).length : (p.unanswered ?? 0) };
}
export const isWaiting = (w: Waiting) => w.dates > 0 || w.wants || w.stays.length > 0 || w.questions > 0;
/** How many things that is, all the dates being one. */
export const toAnswer = (w: Waiting): number => Number(w.dates > 0) + Number(w.wants) + w.stays.length + w.questions;
export const waitingLines = (w: Waiting): string[] => [
  w.dates ? "Which dates work" : "",
  w.stays.length ? `${w.stays.length} ${w.stays.length === 1 ? "place" : "places"} to stay to look at` : "",
  w.questions ? `${w.questions} ${w.questions === 1 ? "question" : "questions"} to answer` : "",
  w.wants ? "What they want in a place to stay" : "",
].filter(Boolean);

/** A text from the planner, to change or send as it is. */
export function reminder(trip: Asking, p: Person, today: string, link?: string): string {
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

/** Whether it still has to be booked. Once its day is over, it's too late to say so. */
export const stillToBook = (i: Pick<Item, "book" | "status" | "day" | "lastDay">, today: string): boolean => needsBooking(i) && !(i.day && (i.lastDay ?? i.day) < today);
/** Everything still to book, soonest first. */
export const toBook = (items: Item[], today: string): Item[] => items.filter((i) => stillToBook(i, today)).sort((a, b) => (a.bookBy ?? a.day ?? "9999").localeCompare(b.bookBy ?? b.day ?? "9999"));
