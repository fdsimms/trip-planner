import { money } from "./parts.ts";
import { hasLeft, share, sleepers } from "./rules.ts";
import { payers } from "./asked.ts";
import { feePayers } from "./pets.ts";
import type { Purses } from "./purse.ts";
import { CURRENCIES, CURRENCY_NAMES, WHOLE_ONLY, type Away, type Cost, type Currency, type Planned, type Stay, type TripView, type UsesApp } from "./types.ts";

export interface Owes {
  from: string;
  to: string;
  cents: number;
  currency: Cost["currency"];
}

/**
 * What someone typed ("45", "$1,200.50", "72,50", "1.200,50") in cents, or null when it can't be read. A comma with one or
 * two numbers after it is a decimal, as in much of Europe, and one with three is a thousand. "1.200" could be either, so it isn't guessed.
 */
export function toCents(typed: string): number | null {
  const t = typed.replace(/[$\s]/g, "");
  const whole = "[1-9]\\d{0,2}";
  const [, n, part = ""] = (new RegExp(`^(\\d+|${whole}(?:,\\d{3})+)(?:\\.(\\d{1,2}))?$`).exec(t) ?? new RegExp(`^(\\d+|${whole}(?:\\.\\d{3})+),(\\d{1,2})$`).exec(t) ?? []) as (string | undefined)[];
  return n === undefined ? null : Number(n.replace(/\D/g, "")) * 100 + Number(part.padEnd(2, "0"));
}

/** The smallest amount of a currency, in cents. There's nothing smaller than a yen. */
export const unitOf = (currency: Currency): number => (WHOLE_ONLY.includes(currency) ? 100 : 1);
/** The most that can be typed: a hundred million, because a house for a week is tens of millions of dong. */
export const MOST_CENTS = 10_000_000_000;

/** Why an amount can't be in this currency, or null when it can. */
export const amountProblem = (cents: number, currency: Currency): string | null => (cents % unitOf(currency) ? `${CURRENCY_NAMES[currency]} don't come in parts. Type a whole number.` : null);

/** A trip that hasn't picked has the two there have always been. */
export const FIRST_CURRENCIES: Currency[] = ["CAD", "USD"];

/** The currencies something on the trip is already in, which stay offered whatever the planners pick. */
export function usedCurrencies(trip: Partial<Pick<TripView, "planned">> & Pick<TripView, "costs" | "stays">): Currency[] {
  const used = new Set([...trip.costs, ...(trip.planned ?? [])].map((x) => x.currency).concat(trip.stays.filter((s) => s.totalCents != null).map((s) => s.currency)));
  return CURRENCIES.filter((c) => used.has(c));
}

/** What a form offers: what the planners picked, and whatever is already in use. */
export function offeredCurrencies(trip: Partial<Pick<TripView, "planned" | "currencies">> & Pick<TripView, "costs" | "stays">): Currency[] {
  const picked = new Set([...(trip.currencies ?? FIRST_CURRENCIES), ...usedCurrencies(trip)]);
  return CURRENCIES.filter((c) => picked.has(c));
}

/** What a new amount is probably in: what the trip's last cost was in, or its last place with a price. */
export const likelyCurrency = (trip: Parameters<typeof offeredCurrencies>[0]): Currency => trip.costs[0]?.currency ?? trip.stays.filter((s) => s.totalCents != null).at(-1)?.currency ?? offeredCurrencies(trip)[0];

const turned = (amounts: Record<string, number>) => Object.fromEntries(Object.entries(amounts).map(([id, n]) => [id, -n]));
/** What each person it was for owes of one cost: their own amount where one was typed, and an even part of the rest for
 *  everyone else. What doesn't divide go one each to the first few, so nothing is lost to rounding. */
export function shares({ cents, split, amounts, currency }: Pick<Cost, "cents" | "split" | "amounts" | "currency">): Map<string, number> {
  // Money that came back is shared the way it was paid.
  if (cents < 0) return new Map([...shares({ cents: -cents, split, amounts: turned(amounts), currency })].map(([id, n]) => [id, -n]));
  const out = new Map(split.filter((id) => id in amounts).map((id) => [id, amounts[id]]));
  const rest = split.filter((id) => !(id in amounts)).sort();
  const unit = unitOf(currency);
  const left = Math.max(0, cents - [...out.values()].reduce((a, b) => a + b, 0)) / unit;
  rest.forEach((id, i) => out.set(id, (Math.floor(left / rest.length) + (i < left % rest.length ? 1 : 0)) * unit));
  return out;
}

/** Why the typed amounts don't work for this cost, or null when they do. */
export function amountsProblem({ cents, split, amounts, currency }: Pick<Cost, "cents" | "split" | "amounts" | "currency">): string | null {
  if (cents < 0) return amountsProblem({ cents: -cents, split, amounts: turned(amounts), currency })?.replace(/ paid\.$/, " that came back.") ?? null;
  const parts = [cents, ...Object.values(amounts)].map((n) => amountProblem(n, currency)).find(Boolean);
  if (parts) return parts;
  const typed = Object.values(amounts).reduce((a, b) => a + b, 0);
  if (typed > cents) return `The amounts add up to ${money(typed, currency)}, which is more than the ${money(cents, currency)} paid.`;
  if (split.length && split.every((id) => id in amounts) && typed !== cents) return `The amounts add up to ${money(typed, currency)}, not ${money(cents, currency)}. Fix one, or leave a box empty to split what's left.`;
  return null;
}

/** What each person has paid beyond their part (above zero) or still owes (below), in one currency. Always adds up to zero. */
export function balances(costs: Cost[], currency: Cost["currency"]): Map<string, number> {
  const out = new Map<string, number>();
  const add = (id: string, cents: number) => out.set(id, (out.get(id) ?? 0) + cents);
  for (const c of costs) {
    if (c.currency !== currency || !c.split.length) continue;
    add(c.paidBy, c.cents);
    for (const [id, owes] of shares(c)) add(id, -owes);
  }
  return out;
}

/** The same with whoever shares money counted as one, under the person who stands for them. */
function pursed(costs: Cost[], currency: Cost["currency"], purses: Purses): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, n] of balances(costs, currency)) out.set(purses[id] ?? id, (out.get(purses[id] ?? id) ?? 0) + n);
  return out;
}

/** Who pays whom to be even, in few payments. Each currency is settled by itself, since nobody agreed on a rate. */
export function settleUp(costs: Cost[], purses: Purses): Owes[] {
  const out: Owes[] = [];
  for (const currency of CURRENCIES) {
    const all = [...pursed(costs, currency, purses)].sort(([a], [b]) => a.localeCompare(b));
    const owed = all.filter(([, n]) => n > 0).map(([id, n]) => ({ id, n }));
    const owing = all.filter(([, n]) => n < 0).map(([id, n]) => ({ id, n: -n }));
    while (owed.length && owing.length) {
      owed.sort((a, b) => b.n - a.n);
      owing.sort((a, b) => b.n - a.n);
      const cents = Math.min(owed[0].n, owing[0].n);
      // A few cents left over from splitting unevenly aren't worth asking anyone for.
      if (cents >= 10) out.push({ from: owing[0].id, to: owed[0].id, cents, currency });
      owed[0].n -= cents;
      owing[0].n -= cents;
      if (!owed[0].n) owed.shift();
      if (!owing[0].n) owing.shift();
    }
  }
  return out;
}

/**
 * Whether paying someone back is down already: the same amount between the same two, with that much no longer owing. Both of
 * them can mark it, on pages that don't know about each other. An amount settleUp names is all one of them had left, so
 * once it's paid there isn't that much between them, unless something new was bought.
 */
export function alreadyPaid(costs: Cost[], { paidBy, split, cents, currency }: Pick<Cost, "paidBy" | "split" | "cents" | "currency">, purses: Purses): boolean {
  const as = (id: string) => purses[id] ?? id, [from, to] = [as(paidBy), as(split[0])];
  if (!costs.some((c) => c.payback && as(c.paidBy) === from && as(c.split[0]) === to && c.cents === cents && c.currency === currency)) return false;
  const now = pursed(costs, currency, purses);
  return Math.min(-(now.get(from) ?? 0), now.get(to) ?? 0) < cents;
}

export interface PlannedLine {
  /** The planned cost's id, the house's, or one of its own for a house's pet fee. */
  id: string;
  title: string;
  /** What's still to be paid of it. */
  cents: number;
  /** What was paid of a house already. */
  paid: number;
  currency: Cost["currency"];
  /** Who it's for, on the trip now. */
  people: string[];
  /** What was typed, when it's an amount for each person. */
  each: number | null;
  /** From a house: what's left of its price, or of its pet fee. */
  house: boolean;
  stayId: string | null;
  petFee: boolean;
  /** A house's price as each person staying there pays it, which isn't even when someone misses a night. */
  parts: Record<string, number> | null;
}

/**
 * Who something new is for when nobody has said: everyone who pays, without whoever has gone home already (`left`). Once the trip is over it can be from any
 * day of it, and what's added by someone who has left themselves is from before they did, so then it's everyone.
 */
export function newSplit(trip: { endsOn: string | null; people: (Away & { id: string; name: string; app?: UsesApp })[] }, me: string, today: string): { split: string[]; left: string[] } {
  const all = payers(trip.people), out = all.filter((p) => hasLeft(p, today));
  const everyone = !trip.endsOn || today > trip.endsOn || out.length === all.length || out.some((p) => p.id === me);
  return { split: all.filter((p) => everyone || !out.includes(p)).map((p) => p.id), left: everyone ? [] : out.map((p) => p.name) };
}

/** What's left to pay of a place. One paid in another currency, as a card often is, can't be taken off its price, so then it's all paid. */
export const leftToPay = (stay: Pick<Stay, "id" | "totalCents" | "currency">, costs: Cost[]): number => unpaid(stay.totalCents, stay, costs, false);
/** The same of its pet fee, which is paid and split by itself. */
const petFeeLeft = (stay: Pick<Stay, "id" | "petFeeCents" | "currency">, costs: Cost[]): number => unpaid(stay.petFeeCents, stay, costs, true);
function unpaid(price: number | null | undefined, stay: Pick<Stay, "id" | "currency">, costs: Cost[], petFee: boolean): number {
  const paid = costs.filter((c) => c.stayId === stay.id && !!c.petFee === petFee);
  return paid.some((c) => c.currency !== stay.currency) ? 0 : Math.max(0, (price ?? 0) - paid.reduce((n, c) => n + c.cents, 0));
}
/** An amount split the way these parts are, down to the last cent. */
export function inParts(parts: Record<string, number>, cents: number, currency: Currency): Record<string, number> {
  const unit = unitOf(currency), all = Object.values(parts).reduce((a, b) => a + b, 0);
  if (!all) return {};
  const out = Object.entries(parts).map(([id, n]) => { const exact = (cents * n) / all / unit; return { id, n: Math.floor(exact), over: exact % 1 }; });
  const spare = Math.round(cents / unit) - out.reduce((a, b) => a + b.n, 0);
  for (const x of [...out].sort((a, b) => b.over - a.over || a.id.localeCompare(b.id)).slice(0, spare)) x.n++;
  return Object.fromEntries(out.map((x) => [x.id, x.n * unit]));
}

/** Everything the trip is still expected to cost: what a planner put down, and what's left of the price of each booked house everyone can see, with its
 *  pet fee for whoever is bringing one there. */
export function plannedLines(trip: Partial<Pick<TripView, "planned" | "pets">> & Pick<TripView, "stays" | "people" | "costs">): PlannedLine[] {
  const all = payers(trip.people).map((p) => p.id);
  const houses = trip.stays.filter((s) => s.booked && s.shown && leftToPay(s, trip.costs)).map((s) => {
    const cents = leftToPay(s, trip.costs);
    const people = payers(sleepers(s, trip.people)).map((p) => p.id);
    return { id: s.id, title: s.title, cents, paid: s.totalCents! - cents, currency: s.currency, people, each: null, house: true, stayId: s.id, petFee: false, parts: inParts(Object.fromEntries(people.map((id) => [id, share(s, trip.people, id)!.cents])), cents, s.currency) };
  });
  const fees = trip.stays.filter((s) => s.booked && s.shown && petFeeLeft(s, trip.costs)).flatMap((s): PlannedLine[] => {
    const cents = petFeeLeft(s, trip.costs), people = feePayers(trip.pets, sleepers(s, trip.people)).map((p) => p.id);
    return people.length ? [{ id: `${s.id}-pets`, title: `Pet fee at ${s.title}`, cents, paid: s.petFeeCents! - cents, currency: s.currency, people, each: null, house: true, stayId: s.id, petFee: true, parts: null }] : [];
  });
  // A copy kept on a phone from before has none.
  const own = (trip.planned ?? []).map((p) => {
    const people = p.split.length ? p.split : all;
    return { id: p.id, title: p.title, cents: p.each ? p.cents * people.length : p.cents, paid: 0, currency: p.currency, people, each: p.each ? p.cents : null, house: false, stayId: null, petFee: false, parts: null };
  });
  return [...houses, ...fees, ...own];
}

/** What's left of something planned once this much of it is paid. */
export const leftOfPlanned = (p: Planned, people: Parameters<typeof payers>[0], paid: number): number => Math.max(0, (p.each ? p.cents * (p.split.length || payers(people).length) : p.cents) - paid);

/** One person's part of what's planned, in each currency there's any of. It's an estimate, so it's rounded. */
export function plannedShare(lines: PlannedLine[], person: string): { currency: Cost["currency"]; cents: number }[] {
  return CURRENCIES.flatMap((currency) => {
    const mine = lines.filter((l) => l.currency === currency && l.people.includes(person));
    return mine.length ? [{ currency, cents: Math.round(mine.reduce((n, l) => n + (l.parts?.[person] ?? l.each ?? l.cents / l.people.length), 0)) }] : [];
  });
}
