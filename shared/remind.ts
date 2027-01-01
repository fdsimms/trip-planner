import { dayText } from "./dates.ts";
import { choosingPlaces, needsBooking, waitingFor } from "./rules.ts";
import { datesLeft, isOver } from "./when.ts";
import { isAsked, myQuestions } from "./asked.ts";
import { isLate, jobsLeft, jobWhen } from "./jobs.ts";
import { names } from "./names.ts";
import type { Item, Job, Person, Stay, TripView } from "./types.ts";

type Asking = Pick<TripView, "stays" | "items" | "startsOn" | "endsOn" | "dates" | "questions" | "people" | "me" | "jobs">;
export interface Waiting { dates: number; wants: boolean; /** Only what they can spend, from somebody who has said the rest. */ spend: boolean; stays: Stay[]; questions: number }
/**
 * What someone still has to do. A place nobody can turn down anymore isn't asked about (`stillAsked`). Whoever is looking is asked for whatever they haven't
 * answered themselves. About anyone else, it's what has no answer at all, so what a planner answered for them is dealt with.
 */
export function waitingOn(trip: Asking, p: Person, today: string): Waiting {
  if (isOver(trip, today) || !isAsked(p)) return { dates: 0, wants: false, spend: false, stays: [], questions: 0 };
  const own = p.id === trip.me, choosing = choosingPlaces(trip), wants = choosing && (!p.wants || (own && !!p.wantsBy));
  return { dates: datesLeft(trip, p).length, wants, spend: choosing && !wants && (!p.wants?.spend || (own && !!p.wants.spendBy)), stays: waitingFor(trip.stays, p, own, { startsOn: trip.startsOn, today }), questions: own ? myQuestions(trip).length : (p.unanswered ?? 0) };
}
export const isWaiting = (w: Waiting) => w.dates > 0 || w.wants || w.spend || w.stays.length > 0 || w.questions > 0;
/** How many things that is, all the dates being one. */
export const toAnswer = (w: Waiting): number => Number(w.dates > 0) + Number(w.wants || w.spend) + w.stays.length + w.questions;
export const waitingLines = (w: Waiting): string[] => [
  w.dates ? "Which dates work" : "",
  w.stays.length ? `${w.stays.length} ${w.stays.length === 1 ? "place" : "places"} to stay to look at` : "",
  w.questions ? `${w.questions} ${w.questions === 1 ? "question" : "questions"} to answer` : "",
  w.wants ? "What they want in a place to stay" : "",
  w.spend ? "What they can spend on places to stay" : "",
].filter(Boolean);

/** A text from the planner, to change or send as it is. */
export function reminder(trip: Asking, p: Person, today: string, link?: string): string {
  const w = waitingOn(trip, p, today);
  const what = [
    w.dates ? "say which dates work for you" : "",
    w.wants ? "say what you'd like in a place to stay" : "",
    w.spend ? "say what you can spend on places to stay" : "",
    w.stays.length ? `look at ${w.stays.length === 1 ? w.stays[0].title : `${w.stays.length} places to stay`}` : "",
    w.questions ? `answer ${w.questions === 1 ? "a quick question" : `${w.questions} quick questions`}` : "",
  ].filter(Boolean);
  const by = [...w.stays.map((s) => s.answerBy), w.dates ? trip.dates.answerBy : null].filter((d): d is string => !!d && d >= today).sort()[0];
  const ask = what.length ? `When you get a chance, could you open our trip and ${names(what)}?${by ? ` I'm hoping to have everyone's answers by ${dayText(by)}.` : ""}` : "", at = link ? `This is your link: ${link}` : "";
  const jobs = jobText(trip, p.id, today);
  return jobs ? [`Hi ${p.name}! ${ask || "A quick reminder about our trip."}`, jobs, at].filter(Boolean).join("\n\n") : [`Hi ${p.name}! ${ask}`, at].filter(Boolean).join(" ");
}

/** What someone is down to do for the others: their jobs, and what they're booking. */
export const booking = (trip: Pick<TripView, "items">, person: string, today: string): Item[] => toBook(trip.items, today).filter((i) => i.booker === person);
export const workLeft = (trip: Pick<TripView, "items" | "jobs" | "startsOn" | "endsOn">, person: string, today: string): { jobs: Job[]; books: Item[] } => ({ jobs: jobsLeft(trip, person, today), books: isOver(trip, today) ? [] : booking(trip, person, today) });
export const workCount = (w: ReturnType<typeof workLeft>): number => w.jobs.length + w.books.length;
/** "Your job by Tuesday, June 1: Ask the host about parking.", or a line for each when there are several. */
function jobText(trip: Asking, person: string, today: string): string {
  const { jobs, books } = workLeft(trip, person, today);
  const all = [...jobs.map((j) => ({ what: j.title, late: isLate(j, today), day: j.day, when: jobWhen(trip, j, today) })), ...books.map((i) => ({ what: `Book ${i.title}`, late: !!i.bookBy && i.bookBy < today, day: i.bookBy, when: i.bookBy ? `By ${dayText(i.bookBy)}` : "" }))];
  const by = (when: string) => (/^(By|Today)\b/.test(when) ? when[0].toLowerCase() + when.slice(1) : `on ${when}`);
  if (all.length > 1) return ["Your jobs:", ...all.map((x) => `${x.what}${x.late ? ` (was due ${dayText(x.day!)})` : x.when ? ` (${by(x.when)})` : ""}`)].join("\n");
  const [x] = all;
  return !x ? "" : x.late ? `Your job: ${x.what}. It was due ${dayText(x.day!)}.` : `Your job${x.when ? ` ${by(x.when)}` : ""}: ${x.what}.`;
}

/** Whether it still has to be booked. Once its day is over, it's too late to say so. */
export const stillToBook = (i: Pick<Item, "book" | "status" | "day" | "lastDay">, today: string): boolean => needsBooking(i) && !(i.day && (i.lastDay ?? i.day) < today);
/** Everything still to book, soonest first. */
export const toBook = (items: Item[], today: string): Item[] => items.filter((i) => stillToBook(i, today)).sort((a, b) => (a.bookBy ?? a.day ?? "9999").localeCompare(b.bookBy ?? b.day ?? "9999"));
