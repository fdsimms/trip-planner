import { asked } from "./asked.ts";
import type { Row } from "./facts.ts";
import { money, short } from "./parts.ts";
import type { Rates } from "./rates.ts";
import { share, sleepers, sleepsOn, tripNights } from "./rules.ts";
import { beside, lowest, maxOf, needsRate, type Beside } from "./spend.ts";
import { stopOn } from "./stops.ts";
import type { Currency, Person, Spend, StayFacts, Stop, TripView } from "./types.ts";
import { wantsAt } from "./wants.ts";

// What everyone can spend on a place to stay, for the planners. How one person's amount is compared with a place is spend.ts.

/** What somebody said, in a few words, about them. `write` is how an amount is written there. */
export const saidText = (spend: Spend | undefined, write: (cents: number, currency: Currency) => string): string =>
  !spend ? "Hasn't said" : spend === "any" ? "Any price" : spend === "private" ? "Would rather not say" : `Up to ${write(spend.max, spend.currency)}`;

type Trip = Pick<TripView, "people" | "stops" | "me">;
const there = (p: Person, s: Stop) => p.wants?.at?.[s.id]?.spend;
const currenciesIn = (trip: Trip): Currency[] => [...new Set(asked(trip.people).flatMap((p) => [p.wants?.spend, ...(trip.stops ?? []).map((s) => there(p, s))]).flatMap((s) => maxOf(s)?.currency ?? []))];
/** Whether comparing them needs exchange rates. */
export const isMixed = (trip: Trip): boolean => currenciesIn(trip).length > 1;

/**
 * What everyone can spend, and the most that works for all of them. Planners see who said what (the owner's choice, 31 December 2026, over only the amount that
 * works for everyone, with no names). Null until somebody has said something, and when there's nobody else to ask. `currency` is what every amount is in, when it's the same one.
 */
export function spending(trip: Trip, to: Currency, rates: Rates | null): { currency: Currency | null; rows: Row[] } | null {
  const people = asked(trip.people), stops = trip.stops ?? [], used = currenciesIn(trip), write = used.length > 1 ? money : short;
  if (people.length < 2 || !people.some((p) => p.wants?.spend)) return null;
  const most = (label: string, said: (Spend | undefined)[], big = false): Row[] => {
    const m = lowest(said, to, rates), all = said.every((s) => s && s !== "private");
    return m ? [{ label: `Works for everyone${label}${all ? "" : " so far"}`, value: `${m.about ? "About " : ""}${write(m.max, m.currency)} a night`, ...(big ? { big } : {}) }] : [];
  };
  return {
    currency: used.length === 1 ? used[0] : null,
    rows: [
      ...most("", people.map((p) => p.wants?.spend), true),
      ...stops.filter((s) => people.some((p) => there(p, s))).flatMap((stop) => most(` in ${stop.name}`, people.map((p) => there(p, stop) ?? p.wants?.spend))),
      ...people.flatMap((p): Row[] => {
        const name = p.id === trip.me ? "You" : p.name, spend = p.wants?.spend;
        return [{ label: name, who: p.id, value: !spend && p.id === trip.me ? "You haven't said" : saidText(spend, write), ...(spend ? {} : { is: "unknown" }) },
          ...stops.flatMap((stop): Row[] => { const s = there(p, stop); return s ? [{ label: `${name} in ${stop.name}`, who: p.id, value: saidText(s, write) }] : []; })];
      }),
    ],
  };
}

/** How many nights somebody is on the trip, or at one stop, for what an amount comes to. None while it has no dates. */
export const nightsThere = (trip: Pick<TripView, "startsOn" | "endsOn" | "stops">, person: Person, stop?: Stop): number =>
  tripNights(trip).filter((n) => sleepsOn(person, n) && (!stop || stopOn(trip.stops, n)?.id === stop.id)).length;

/** A place, which can be one that a planner is still typing. */
type Priced = Pick<StayFacts, "who" | "checkIn" | "checkOut" | "totalCents" | "currency" | "town">;
const wanted = (stay: Priced, p: Person, stops: Stop[] | undefined) => wantsAt(p.wants, stay, stops)?.spend;
/** Whether saying who a place is too much for needs exchange rates. */
export const ratesFor = (stay: Priced, people: Person[], stops: Stop[] | undefined): boolean => asked(sleepers(stay, people)).some((p) => needsRate(wanted(stay, p, stops), stay.currency));

export type Over = Beside & { person: Person };
/** Who a place is too much for, of everyone staying there who's asked. Only for a planner: nobody else is sent what others said. */
export const tooMuchFor = (stay: Priced, people: Person[], stops: Stop[] | undefined, rates: Rates | null): Over[] =>
  asked(sleepers(stay, people)).flatMap((person) => {
    const b = beside(wanted(stay, person, stops), share(stay, people, person.id), stay.currency, rates);
    return b?.over ? [{ ...b, person }] : [];
  });
/** What a night there is, and what each of them said. */
export function tooMuchRows(over: Over[], currency: Currency, me: string): Row[] {
  const about = over.some((o) => o.about), write = about ? money : short, name = (o: Over) => (o.person.id === me ? "You" : o.person.name);
  const night = (label: string, o: Over, same = `In ${o.max.currency}`): Row[] => [{ label: `${label}, a night`, value: write(o.night, currency) }, ...(o.about ? [{ label: same, value: `About ${money(o.at!, o.max.currency)}` }] : [])];
  const alike = over.every((o) => o.night === over[0].night && o.max.currency === over[0].max.currency);
  return [
    ...(alike ? over.slice(0, 1).flatMap((o) => night("Each person", o)) : over.flatMap((o) => night(name(o), o, `${name(o)}, in ${o.max.currency}`).map((r) => ({ ...r, who: o.person.id })))),
    ...over.map((o): Row => ({ label: `${name(o)} said`, who: o.person.id, value: saidText(o.max, write) })),
  ];
}
