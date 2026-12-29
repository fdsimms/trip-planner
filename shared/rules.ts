import { addDays, daysBetween } from "./dates.ts";
import { PARTS, type Answer, type GivenAnswer, type Part, type Person, type Stay, type StayFacts, type Wants } from "./types.ts";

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

export const ANSWERS: Record<Answer, string> = { works: "Works for me", unsure: "Not sure", no: "Doesn't work" };

/** Whether nothing is waiting for someone: they've said what they want, looked at every house, and answered every open question and set of dates. */
export const isReady = (person: { id: string; wants: Wants | string | null }, stays: Stay[], openQuestions: number, dates: number): boolean => !!person.wants && !waitingFor(stays, person).length && !openQuestions && !dates;
