import { addDays, asDate, dayText, daysBetween, nightsBetween, weekdayName } from "./dates.ts";
import type { DateChoice, StayFacts, TripView, UsesApp } from "./types.ts";
import { outsideDays } from "./rules.ts";
import { asked, isAsked, theirOwn } from "./asked.ts";
import type { Item } from "./types.ts";

// Agreeing on when to go. A choice is a first and last day of any length: one night, a long weekend or three weeks.

/** The most choices one trip can ask about. Past this nobody answers them all. */
export const MOST_CHOICES = 20;
export interface Span { from: string; to: string }

/** A trip whose dates aren't picked yet is never over. */
export const isOver = (trip: { endsOn: string | null }, today: string): boolean => !!trip.endsOn && today > trip.endsOn;

/** The choices someone still has to answer. None once the dates are picked. Whoever is looking has to have answered themselves. */
export const datesLeft = (trip: Pick<TripView, "dates" | "me">, p: { id: string; app?: UsesApp }): DateChoice[] =>
  trip.dates.asking && isAsked(p) ? trip.dates.choices.filter((c) => !(p.id === trip.me ? theirOwn(c.answers) : c.answers).some((a) => a.personId === p.id)) : [];

/** Who said what about one, and who hasn't said, of those who are asked. Silence is never a yes. */
export function whoSaid<P extends { id: string; app?: UsesApp }>(c: DateChoice, people: P[]): { works: P[]; maybe: P[]; no: P[]; quiet: P[] } {
  const of = (a: string | undefined) => asked(people).filter((p) => c.answers.find((x) => x.personId === p.id)?.answer === a);
  return { works: of("works"), maybe: of("maybe"), no: of("no"), quiet: of(undefined) };
}
/** Best first: the fewest who can't, then the most it works for, then the fewest who'd have to make it work, then the soonest. */
export function bestFirst(choices: DateChoice[], people: { id: string; app?: UsesApp }[]): DateChoice[] {
  const n = new Map(choices.map((c) => [c, whoSaid(c, people)]));
  return [...choices].sort((a, b) => {
    const [x, y] = [n.get(a)!, n.get(b)!];
    return x.no.length - y.no.length || y.works.length - x.works.length || x.maybe.length - y.maybe.length || a.from.localeCompare(b.from) || a.to.localeCompare(b.to);
  });
}

/** Every time from one day to another that starts on this weekday (0 is Sunday) and lasts this many nights, all of it inside. */
export function spansIn(weekday: number, nights: number, from: string, to: string): Span[] {
  const out: Span[] = [];
  let d = addDays(from, (weekday - asDate(from).getDay() + 7) % 7);
  for (; addDays(d, nights) <= to && out.length < 60; d = addDays(d, 7)) out.push({ from: d, to: addDays(d, nights) });
  return out;
}

/** "Friday to Monday". */
export const weekdaysText = ({ from, to }: Span) => (from === to ? weekdayName(from) : `${weekdayName(from)} to ${weekdayName(to)}`);
/** Said only when the weekdays don't make it plain. */
export const nightsText = ({ from, to }: Span) => { const n = nightsBetween(from, to); return n >= 6 ? `${n} nights` : ""; };

/** The nth of a weekday in a month (0 is January), or the last one when n is 0. */
const nth = (y: number, month: number, weekday: number, n: number) => {
  const key = (m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const first = 1 + ((weekday - asDate(key(month, 1)).getDay() + 7) % 7);
  if (n) return key(month, first + (n - 1) * 7);
  const last = first + 28;
  return last <= new Date(y, month + 1, 0).getDate() ? key(month, last) : key(month, last - 7);
};
/** US federal holidays, on the day itself. A Monday off is what makes a long weekend easy. */
const holidays = (y: number): [string, string][] => [
  [`${y}-01-01`, "New Year's Day"], [nth(y, 0, 1, 3), "Martin Luther King Jr. Day"], [nth(y, 1, 1, 3), "Presidents' Day"], [nth(y, 4, 1, 0), "Memorial Day"], [`${y}-06-19`, "Juneteenth"], [`${y}-07-04`, "Independence Day"],
  [nth(y, 8, 1, 1), "Labor Day"], [nth(y, 9, 1, 2), "Columbus Day"], [`${y}-11-11`, "Veterans Day"], [nth(y, 10, 4, 4), "Thanksgiving"], [`${y}-12-25`, "Christmas Day"],
];
/** The first holiday inside these days, if there is one. */
export function holidayOn({ from, to }: Span): { day: string; name: string } | undefined {
  const [day, name] = [from, to].flatMap((d) => holidays(asDate(d).getFullYear())).find(([d]) => d >= from && d <= to) ?? [];
  return day ? { day, name: name! } : undefined;
}
/** "Monday is Columbus Day", or nothing. */
export function holidayIn(span: Span): string {
  const h = holidayOn(span);
  return h ? `${nightsBetween(span.from, span.to) < 7 ? weekdayName(h.day) : dayText(h.day)} is ${h.name}` : "";
}
/** The whole weeks, Sunday to Saturday, that these days fall in. */
export const weeksOf = ({ from, to }: Span) => daysBetween(addDays(from, -asDate(from).getDay()), addDays(to, 6 - asDate(to).getDay()));

/** What picking these would disturb: booked houses with a night outside them, and plans on days that wouldn't be part of the trip. */
export function upsets<S extends Pick<StayFacts, "booked" | "checkIn" | "checkOut">>(trip: { stays: S[]; items: Pick<Item, "day" | "draftDay">[] }, { from, to }: Span): { stays: S[]; plans: number } {
  return {
    stays: trip.stays.filter((s) => s.booked && s.checkIn && s.checkOut && (s.checkIn < from || s.checkOut > to)),
    plans: outsideDays(trip.items, from, to).length,
  };
}
export const tooLong = ({ from, to }: Span) => daysBetween(from, to).length > 90;
