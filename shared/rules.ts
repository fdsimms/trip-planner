import { addDays, dayText, daysBetween } from "./dates.ts";
import { PARTS, type Answer, type GivenAnswer, type Item, type Part, type Person, type Stay, type StayFacts, type Wants } from "./types.ts";

/** How far someone has got with a house. An answer about something that has changed since doesn't count. */
export interface Standing<P = Person> {
  person: P;
  left: Part[];
  worries: GivenAnswer[];
}
export function standing<P extends { id: string }>(stay: Pick<Stay, "answers">, person: P): Standing<P> {
  const given = stay.answers.filter((a) => a.personId === person.id && !a.stale);
  return {
    person,
    left: PARTS.filter((p) => !given.some((a) => a.part === p)),
    worries: PARTS.flatMap((p) => given.filter((a) => a.part === p && a.answer !== "works")),
  };
}

/** A house suits everyone once each person has looked at every part of it and said it works. Silence is never a yes. */
export function everyoneHappy(stay: Pick<Stay, "answers">, people: Person[]): boolean {
  return people.length > 0 && people.every((p) => { const s = standing(stay, p); return !s.left.length && !s.worries.length; });
}

/** Houses waiting for this person: shown to them, with parts they haven't looked at. Soonest answer first. */
export function waitingFor<S extends Stay>(stays: S[], person: { id: string }): S[] {
  return stays
    .filter((s) => s.shown && standing(s, person).left.length)
    .sort((a, b) => (a.answerBy ?? "9999").localeCompare(b.answerBy ?? "9999"));
}

/** Where everyone sleeps on a night: only a house that's booked counts. */
export const stayOn = <S extends Pick<StayFacts, "booked" | "checkIn" | "checkOut">>(stays: S[], night: string): S | undefined =>
  stays.find((s) => s.booked && s.checkIn && s.checkOut && s.checkIn <= night && night < s.checkOut);

/** The trip's nights with nothing booked. */
export const openNights = (trip: { startsOn: string | null; endsOn: string | null; stays: Pick<StayFacts, "booked" | "checkIn" | "checkOut">[] }): string[] =>
  !trip.startsOn || !trip.endsOn || trip.startsOn >= trip.endsOn ? [] : daysBetween(trip.startsOn, addDays(trip.endsOn, -1)).filter((n) => !stayOn(trip.stays, n));

/** Booked places that don't add up: two on the same night, nights that aren't part of the trip, and people with no room. */
export function stayProblems(trip: { startsOn: string | null; endsOn: string | null; people: { id: string; name: string }[]; stays: (Pick<Stay, "id" | "title" | "booked" | "checkIn" | "checkOut"> & { rooms: { people: string[] }[] })[] }): { stayId: string; text: string }[] {
  const booked = trip.stays.filter((s) => s.booked);
  return booked.flatMap((s, n) => {
    const out: string[] = [];
    const { checkIn, checkOut } = s;
    if (checkIn && checkOut) {
      for (const o of booked.slice(n + 1)) {
        if (!o.checkIn || !o.checkOut || o.checkIn >= checkOut || checkIn >= o.checkOut) continue;
        out.push(`${s.title} and ${o.title} are both booked for the night of ${dayText(checkIn > o.checkIn ? checkIn : o.checkIn)}.`);
      }
      if (trip.startsOn && trip.endsOn && (checkIn < trip.startsOn || checkOut > trip.endsOn)) out.push(`${s.title} is booked for nights that aren't part of the trip.`);
    }
    const without = trip.people.filter((p) => !s.rooms.some((r) => r.people.includes(p.id))).map((p) => p.name);
    // No one in any room means rooms haven't been picked yet, which the app says elsewhere.
    if (without.length && without.length < trip.people.length) out.push(`No room yet at ${s.title}: ${without.join(", ")}.`);
    return out.map((text) => ({ stayId: s.id, text }));
  });
}

export const ANSWERS: Record<Answer, string> = { works: "Works for me", unsure: "Not sure", no: "Doesn't work" };

/** Whether nothing is waiting for someone: they've said what they want, looked at every house, and answered every open question and set of dates. */
export const isReady = (person: { id: string; wants: Wants | string | null }, stays: Stay[], openQuestions: number, dates: number): boolean => !!person.wants && !waitingFor(stays, person).length && !openQuestions && !dates;

// Splitting up. A split is only two things on the plan at the same time with different people in them.

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
/** Whether two things on the plan are at the same time. One with no end is taken to last an hour, and one with no start is at no time. */
export function sameTime(a: Pick<Item, "day" | "draftDay" | "at" | "until">, b: Pick<Item, "day" | "draftDay" | "at" | "until">): boolean {
  if (isIdea(a) || a.day !== b.day || a.draftDay !== b.draftDay || !a.at || !b.at) return false;
  const span = (at: string, until: string | null) => [minutes(at), until ? minutes(until) + (until <= at ? 1440 : 0) : minutes(at) + 60];
  const [[from, to], [start, end]] = [span(a.at, a.until), span(b.at, b.until)];
  return from < end && start < to;
}
/** The plan as it is for one person: what they're doing, and what's left to others. Something they said isn't for them is
 *  others', and so is something they haven't answered that's at the same time as something they're in for. */
export function yourDay<I extends Item>(items: I[], person: string): { mine: I[]; others: I[] } {
  const isMine = (i: I) => i.in.includes(person) || (!i.out.includes(person) && !items.some((o) => o !== i && o.in.includes(person) && sameTime(i, o)));
  return { mine: items.filter(isMine), others: items.filter((i) => !isMine(i)) };
}
/** Who still has to say which way they're going where there's a choice: things at the same time, none of which they're in for,
 *  and at least one of which they haven't turned down. */
export function notPicked<P extends { id: string }>(items: Item[], people: P[]): P[] {
  const choices = items.map((i) => items.filter((o) => o === i || sameTime(i, o))).filter((c) => c.length > 1);
  return people.filter((p) => choices.some((c) => !c.some((i) => i.in.includes(p.id)) && !c.every((i) => i.out.includes(p.id))));
}

/** Not on a day, neither a date nor one of the draft's. */
export const isIdea = (i: Pick<Item, "day" | "draftDay">): boolean => !i.day && !i.draftDay;
/** What's on a day that wouldn't be part of the trip on these dates: these go back to the ideas. */
export const outsideDays = <I extends Pick<Item, "day" | "draftDay">>(items: I[], from: string, to: string): I[] => {
  const days = daysBetween(from, to).length;
  return items.filter((i) => (i.day ? i.day < from || i.day > to : !!i.draftDay && i.draftDay > days));
};
