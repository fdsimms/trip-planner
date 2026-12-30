import { plannedLines, plannedShare, usedCurrencies } from "./costs.ts";
import { ownSums } from "./off.ts";
import { money } from "./parts.ts";
import { CURRENCIES, type Cost, type Currency, type TripView } from "./types.ts";

// What the trip comes to in one currency: one total at the top of Costs (the owner's choice, 30 December 2026, over a line under each sum). It's rough on
// purpose, because rates change every day. What people owe each other never goes through a rate: that's settled in each currency by itself (settleUp).

/** How many of each currency one US dollar is, and the day that's from. */
export interface Rates { day: string; per: Partial<Record<Currency, number>> }

const convert = (cents: number, from: Currency, to: Currency, rates: Rates | null): number | null => {
  if (from === to) return cents;
  const [a, b] = [rates?.per[from], rates?.per[to]];
  return a && b ? (cents / a) * b : null;
};
/** Dollars and not cents, because a rate from yesterday doesn't know the cents. */
const whole = (cents: number) => Math.round(cents / 100) * 100;

export interface TotalLine { currency: Currency; cents: number; /** The same in the currency it's shown in, rounded. */ about: number }
export interface Total {
  in: Currency;
  /** Their part of what was paid, and of what's planned, in each currency. */
  paid: TotalLine[];
  planned: TotalLine[];
  soFar: number;
  toCome: number;
  /** Everyone's together, planned and paid. */
  everyone: number;
  /** Nothing had to be converted, rounded or guessed, so it's the exact amount. */
  exact: boolean;
}

type Trip = Pick<TripView, "stays" | "people" | "costs"> & Partial<Pick<TripView, "planned" | "currencies" | "shownIn">>;
// Where most groups are from comes before where they're going.
const LIKELY: Currency[] = ["CAD", "USD", "EUR", "GBP"];
/** The currency the total is in: what they picked, or until then one that something is already in. */
export function shownIn(trip: Trip): Currency {
  const used = usedCurrencies(trip);
  return trip.shownIn ?? [...LIKELY, ...CURRENCIES].find((c) => used.includes(c)) ?? trip.currencies?.[0] ?? "CAD";
}
/** Whether a total in this currency needs exchange rates. */
export const needsRates = (trip: Trip, to: Currency): boolean => usedCurrencies(trip).some((c) => c !== to);

type Sum = { currency: Currency; cents: number };
const added = (all: Sum[]): Sum[] => CURRENCIES.flatMap((currency) => {
  const cents = all.filter((x) => x.currency === currency).reduce((n, x) => n + x.cents, 0);
  return cents ? [{ currency, cents }] : [];
});
/** Their part of everything, a sum for each currency. */
function partsOf(trip: Trip, ids: string[]) {
  const planned = plannedLines(trip);
  return {
    paid: added(ids.flatMap((id) => ownSums(trip.costs, id).map((s) => ({ currency: s.currency, cents: s.part })))),
    planned: added(ids.flatMap((id) => plannedShare(planned, id))),
  };
}
/** For when there are no rates: each currency by itself, paid and planned together. */
export const eachIn = (trip: Trip, ids: string[]): Sum[] => { const { paid, planned } = partsOf(trip, ids); return added([...paid, ...planned]); };

/** `ids` is whoever it's for: someone, with whoever shares money with them. Null when a rate it needs isn't known. */
export function totalIn(trip: Trip, ids: string[], to: Currency, rates: Rates | null): Total | null {
  const planned = plannedLines(trip), own = (c: Cost) => !c.payback, mine = partsOf(trip, ids);
  const all = added([...trip.costs.filter(own), ...planned]);
  const exact = !planned.length && [...mine.paid, ...all].every((x) => x.currency === to);
  const inIt = (sums: Sum[]): TotalLine[] | null => {
    const lines = sums.map((x) => ({ ...x, at: convert(x.cents, x.currency, to, rates) }));
    return lines.some((l) => l.at == null) ? null : lines.map(({ at, ...l }) => ({ ...l, about: exact ? at! : whole(at!) }));
  };
  const [p, q, e] = [inIt(mine.paid), inIt(mine.planned), inIt(all)];
  if (!p || !q || !e) return null;
  // Each is rounded before they're added, so what's on the screen adds up to what's under it.
  const add = (lines: TotalLine[]) => lines.reduce((n, l) => n + l.about, 0);
  return { in: to, paid: p, planned: q, soFar: add(p), toCome: add(q), everyone: add(e), exact };
}

/** "1 EUR is about $1.10 USD", the way round that isn't a tiny part of something. */
export function rateText(from: Currency, to: Currency, rates: Rates): string | null {
  const one = convert(100, from, to, rates);
  if (one == null) return null;
  const said = (a: Currency, b: Currency, cents: number) => `${money(100, a)} is about ${money(cents >= 10_000 ? whole(cents) : Math.round(cents), b)}`;
  return one >= 10 ? said(from, to, one) : said(to, from, convert(100, to, from, rates)!);
}
