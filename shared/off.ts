import { shares, unitOf } from "./costs.ts";
import { dayText, weekdayText } from "./dates.ts";
import { isTaxi, isTravel } from "./flights.ts";
import { money } from "./parts.ts";
import { isAsked, payers } from "./asked.ts";
import { names as list } from "./names.ts";
import { feePayers } from "./pets.ts";
import { isIdea, isSkipped, namedOn, share, sleepers, staysHere, stillAsked } from "./rules.ts";
import type { Car, Cost, Currency, Item, PackItem, Person, TripView } from "./types.ts";

// Someone who isn't coming anymore. What they still pay for is settled one cost at a time (the owner's choice, 30 December 2026, over one answer
// for all of them): the ferry may be refunded when the deposit isn't.

/** What taking someone off asks about: what they'd pay part of. Paying somebody back isn't, and neither is what they bought only for themselves. */
export const costsFor = (costs: Cost[], person: string): Cost[] => costs.filter((c) => !c.payback && c.split.includes(person) && !(c.paidBy === person && c.split.length === 1));

/**
 * A cost once someone doesn't pay their part of it anymore. The others it was for cover it, and when it was only for them, whoever paid does.
 * With an amount typed for everybody else there's nobody to split what's left, so it goes evenly on top of what they had.
 */
export function without(cost: Cost, person: string): Cost {
  if (!cost.split.includes(person)) return cost;
  const split = cost.split.filter((p) => p !== person);
  if (!split.length) return { ...cost, split: [cost.paidBy], amounts: {} };
  const { [person]: _theirs, ...amounts } = cost.amounts;
  if (!split.every((p) => p in amounts)) return { ...cost, split, amounts };
  const left = cost.cents - Object.values(amounts).reduce((a, b) => a + b, 0);
  const more = shares({ cents: left, split, amounts: {}, currency: cost.currency });
  return { ...cost, split, amounts: Object.fromEntries(split.map((p) => [p, amounts[p] + more.get(p)!])) };
}

/** An amount beside others in the same currency, where saying which each time is too much. */
export const amount = (cents: number, currency: Currency): string => money(cents, currency).replace(/ (CAD|USD)$/, "");

/** What it means for everyone else when someone doesn't pay their part of a cost. `you` is whoever is reading. */
export function othersPay(cost: Cost, person: { id: string; name: string }, you: string, nameOf: (id: string) => string): string {
  const now = without(cost, person.id);
  if (cost.split.length === 1 && cost.cents < 0) return `${cost.paidBy === you ? "You keep" : `${nameOf(cost.paidBy)} keeps`} this`;
  if (cost.split.length === 1) return `Nobody pays ${cost.paidBy === you ? "you" : nameOf(cost.paidBy)} back for this`;
  if (cost.cents < 0 && cost.split.length > 1) return `${person.name}'s ${amount(-shares(cost).get(person.id)!, cost.currency)} goes to the others`;
  const each = [...shares(now).values()], most = Math.max(...each);
  if (each.length === 1) return `${now.split[0] === you ? "You pay" : `${nameOf(now.split[0])} pays`} ${amount(most, cost.currency)}`;
  // Cents that don't divide go to some of them and not others.
  if (most - Math.min(...each) <= unitOf(cost.currency)) return `The other ${each.length} pay ${amount(most, cost.currency)} each`;
  return `The other ${each.length} split ${person.name}'s ${amount(shares(cost).get(person.id)!, cost.currency)}`;
}

/** One line of what someone owes: above zero is theirs to pay, below is what they've paid already. */
export interface OwnLine {
  /** Their part of a cost, a cost they paid, paying somebody back, or being paid back. */
  kind: "part" | "paid" | "back" | "got";
  title: string;
  /** Who they paid back, or who paid them. */
  who: string | null;
  cents: number;
  currency: Currency;
}
/** How what someone owes adds up, oldest first. The lines in one currency add up to what `balances` says of them. */
export function ownLines(costs: Cost[], person: string): OwnLine[] {
  return [...costs].reverse().flatMap((c): OwnLine[] => {
    const own = shares(c).get(person) ?? 0, line = { title: c.title, currency: c.currency };
    if (c.payback) return c.paidBy === person ? [{ ...line, kind: "back", who: c.split[0], cents: -c.cents }] : own ? [{ ...line, kind: "got", who: c.paidBy, cents: own }] : [];
    return [...(own ? [{ ...line, kind: "part", who: null, cents: own } as const] : []), ...(c.paidBy === person ? [{ ...line, kind: "paid", who: null, cents: -c.cents } as const] : [])];
  });
}
/** The same in three numbers for each currency: their part of everything, what they've paid already, and what's left (below zero, they get it back). */
export function ownSums(costs: Cost[], person: string): { currency: Currency; part: number; paid: number; left: number }[] {
  const lines = ownLines(costs, person);
  return [...new Set(lines.map((l) => l.currency))].map((currency) => {
    const add = (part: boolean) => lines.filter((l) => l.currency === currency && (l.kind === "part") === part).reduce((n, l) => n + l.cents, 0);
    const [part, others] = [add(true), add(false)];
    return { currency, part, paid: -others, left: part + others };
  });
}

/** Something that's different once someone is off the trip, in the words the page and Claude say it in. */
export interface Change { kind: "pet" | "room" | "car" | "bring" | "job" | "book" | "plan" | "ticket" | "cost" | "planned"; title: string; lines: string[] }

/** Whoever was driving it isn't coming, and nobody has taken over. */
export const noDriver = (car: Pick<Car, "driver" | "leftBy">): boolean => !car.driver && !!car.leftBy;
/** What somebody still has to do for the others on a day of the trip after they've gone home, for a planner (the owner's choice, 1 January 2027, over leaving it to them to
 *  notice): a job, or driving a car that others are still in. Each is as it's shown, and `text` says it in one sentence, for Claude. */
export function afterTheyGo(trip: Pick<TripView, "people" | "jobs" | "cars" | "endsOn">, today: string): { text: string; title: string; facts: string[]; who: string[]; href: string }[] {
  const { endsOn } = trip, went = (id: string | null) => trip.people.find((p) => p.id === id && !!p.leaves && !!endsOn && p.leaves < endsOn);
  if (!endsOn) return [];
  return [
    ...(trip.jobs ?? []).flatMap((j) => {
      const p = went(j.who);
      if (!p || j.done || !j.day || j.day <= p.leaves! || j.day > endsOn || j.day < today) return [];
      const title = `${p.name} has a job after they leave`;
      return [{ title, facts: [j.title, weekdayText(j.day)], who: [], href: `packing/jobs/${j.id}`, text: `${title}: ${j.title}, on ${weekdayText(j.day)}. They leave ${weekdayText(p.leaves!)}.` }];
    }),
    ...(trip.cars ?? []).flatMap((c) => {
      const p = went(c.driver), still = p ? c.riders.filter((id) => trip.people.some((r) => r.id === id && (r.leaves ?? endsOn) > p.leaves!)) : [];
      if (!p || !still.length) return [];
      const title = `${c.title} has no driver after ${dayText(p.leaves!)}`;
      return [{ title, facts: [`${p.name} is driving, and leaves that day`, "Still riding in it:"], who: still, href: "travel", text: `${title}. ${p.name} is driving, and leaves that day. Still riding in it: ${list(still.map((id) => trip.people.find((r) => r.id === id)!.name))}.` }];
    }),
  ];
}
export const nobodyBrings = (p: Pick<PackItem, "broughtBy" | "leftBy">): boolean => !p.broughtBy && !!p.leftBy;
export const ridingText = (riders: string[]): string => (riders.length ? `${list(riders)} ${riders.length === 1 ? "was" : "were"} riding in it` : "");
/** A flight, train, bus, boat or taxi that only people who aren't coming were on. It stays theirs, because a flight with nobody on it is everyone's, and a taxi is always somebody's. */
export const onlyTheirs = (i: Pick<Item, "kind" | "in" | "status" | "day" | "draftDay">, coming: ReadonlySet<string>): boolean => (isTravel(i.kind) || isTaxi(i.kind)) && !isIdea(i) && !isSkipped(i) && i.in.length > 0 && !i.in.some((p) => coming.has(p));
/** Who has said they're in for something or not, of those who are coming. */
export function whoIsIn<I extends Pick<Item, "kind" | "in" | "out" | "status" | "day" | "draftDay">>(i: I, coming: ReadonlySet<string>): Pick<I, "in" | "out"> {
  return { in: onlyTheirs(i, coming) ? i.in : i.in.filter((p) => coming.has(p)), out: i.out.filter((p) => coming.has(p)) };
}

/** What else changes when a planner takes someone off, beside the costs. The trip has to be a planner's, who's sent everyone's answers. */
export function whatElse(trip: Pick<TripView, "people" | "pets" | "stays" | "cars" | "items" | "packing" | "jobs" | "souvenirs" | "planned" | "tickets" | "startsOn">, p: Person, today: string): Change[] {
  const nameOf = (id: string) => trip.people.find((x) => x.id === id)?.name ?? "Someone";
  const rest = trip.people.filter((x) => x.id !== p.id), coming = new Set(rest.map((x) => x.id));
  const out: Change[] = [];
  for (const pet of (trip.pets ?? []).filter((x) => x.people.length === 1 && x.people[0] === p.id)) out.push({ kind: "pet", title: `${pet.name} isn't coming either`, lines: [`Only ${p.name} is bringing ${pet.name}`] });
  for (const s of trip.stays) for (const r of s.rooms.filter((x) => x.people.includes(p.id))) {
    const others = r.people.filter((x) => coming.has(x) && namedOn(s, x)).map(nameOf);
    out.push({ kind: "room", title: others.length ? `${p.name}'s place in ${r.name} is free` : `${r.name} is free`, lines: others.length ? [`${list(others)} ${others.length === 1 ? "is" : "are"} still in it`, s.title] : [`${p.name}'s room in ${s.title}`] });
  }
  for (const c of trip.cars ?? []) {
    if (c.driver === p.id) out.push({ kind: "car", title: `${c.title} has no driver`, lines: [ridingText(c.riders.map(nameOf))].filter(Boolean) });
    else if (c.riders.includes(p.id)) out.push({ kind: "car", title: `${p.name}'s seat in ${c.title} is free`, lines: [] });
  }
  for (const x of trip.packing.filter((x) => x.broughtBy === p.id)) out.push({ kind: "bring", title: `Nobody is bringing ${x.title}`, lines: [`${p.name} was`] });
  for (const x of trip.souvenirs.filter((x) => x.getBy === p.id && !x.got)) out.push({ kind: "bring", title: `Nobody is getting ${x.what}`, lines: [`${p.name} was`] });
  for (const x of (trip.jobs ?? []).filter((x) => x.who === p.id && !x.done)) out.push({ kind: "job", title: `Nobody is doing this: ${x.title}`, lines: [`${p.name} was`] });
  for (const i of trip.items.filter((x) => x.booker === p.id)) out.push({ kind: "book", title: `Nobody is booking ${i.title}`, lines: [`${p.name} was`] });
  for (const i of trip.items.filter((x) => onlyTheirs(x, coming) && x.in.includes(p.id))) out.push({ kind: "plan", title: `Nobody else is on ${i.title}`, lines: ["It stays on the plan until you take it off"] });
  for (const t of (trip.tickets ?? []).filter((x) => x.personId === p.id)) {
    const on = trip.items.find((i) => i.id === t.itemId)?.title ?? trip.stays.find((s) => s.id === t.stayId)?.title;
    out.push({ kind: "ticket", title: `${p.name} can't open ${t.title} anymore`, lines: [...(on ? [`It's on ${on}`] : []), "Planners still can"] });
  }
  for (const s of trip.stays.filter((x) => x.totalCents && staysHere(x, p))) {
    const now = payers(sleepers(s, rest)).map((x) => ({ was: share(s, trip.people, x.id), is: share(s, rest, x.id) }));
    if (now.every(({ was, is }) => was?.cents === is?.cents)) continue;
    const [{ was, is }] = now, even = now.every((x) => !x.was!.uneven && !x.is!.uneven);
    // Everyone who had said the cost works is asked again, because it isn't the cost they said it about (`partKey`, server/src/stays.ts).
    const again = s.shown && stillAsked(s, { startsOn: trip.startsOn, today }) && s.answers.some((a) => a.part === "cost" && !a.stale && a.personId !== p.id && rest.some((x) => x.id === a.personId && isAsked(x)));
    out.push({ kind: "cost", title: even ? `${s.title} is ${amount(is!.cents, s.currency)} each` : `${s.title} costs everyone else more`, lines: [...(even ? [`It was ${amount(was!.cents, s.currency)}`] : []), ...(again ? [s.kind === "hotel" ? "Everyone is asked about it again" : "Everyone is asked about the cost again"] : [])] });
  }
  for (const s of trip.stays.filter((x) => x.petFeeCents)) {
    const [was, is] = [trip.people, rest].map((people) => feePayers(trip.pets, sleepers(s, people)));
    if (!is.length || !was.some((x) => x.id === p.id)) continue;
    const each = (n: number) => amount(Math.round(s.petFeeCents! / n), s.currency);
    out.push({ kind: "cost", title: is.length === 1 ? `${is[0].name} pays all of the pet fee at ${s.title}` : `The pet fee at ${s.title} is ${each(is.length)} each`, lines: [is.length === 1 ? `It's ${each(1)}` : `It was ${each(was.length)}`] });
  }
  for (const x of (trip.planned ?? []).filter((x) => x.split.length === 1 && x.split[0] === p.id)) out.push({ kind: "planned", title: `${x.title} isn't a planned cost anymore`, lines: [`It was only for ${p.name}`] });
  return out;
}
