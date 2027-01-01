import { addDays } from "./dates.ts";
import { endsAfter, isTaxi, isTravel } from "./flights.ts";
import { isIdea, isSkipped } from "./rules.ts";
import type { Item, ItemKind, Stop } from "./types.ts";

/** A move the stops call for: to the first one, from each to the next, and home from the last. */
export interface Leg {
  /** The stop it arrives at, or "home". It stays the same when a stop is renamed or moved. */
  key: string;
  title: string;
  /** Empty where it isn't a stop: where people start, and home. */
  from: string;
  to: string;
  /** The day it's due, and the days something for it can leave or arrive on. */
  day: string;
  first: string;
  last: string;
  /** For going home from a trip that goes on after its last stop: from this day until it's due, something is a day out and not the way home. */
  idle?: string;
  /** For getting to the first stop and going home, which can start or end anywhere else: the stops it isn't between. */
  stops?: string[];
}

/** `endsOn` is the trip's last day, which can be after the last stop's. */
export function stopLegs(stops: Stop[] | undefined, endsOn: string | null): Leg[] {
  const s = [...(stops ?? [])].sort((a, b) => a.firstDay.localeCompare(b.firstDay));
  if (!s.length) return [];
  const names = s.map((x) => x.name);
  const into = s.map((to, i): Leg => {
    const from = s[i - 1];
    // Getting to the first one can leave up to two days ahead.
    return { key: to.id, ...(from ? {} : { stops: names }), title: from ? `${from.name} to ${to.name}` : `Getting to ${to.name}`, from: from?.name ?? "", to: to.name, day: to.firstDay, first: from ? from.lastDay : addDays(to.firstDay, -2), last: to.firstDay };
  });
  const end = s[s.length - 1]!, after = addDays(end.lastDay, 1), day = endsOn && endsOn > end.lastDay ? endsOn : end.lastDay;
  return [...into, { key: "home", stops: names, title: `Going home from ${end.name}`, from: end.name, to: "", day, first: end.lastDay, last: addDays(day, 1), ...(day > after ? { idle: addDays(after, 1) } : {}) }];
}

/** What can get someone from one stop to another. A rental car is picked up, so it isn't a leg of its own. */
export const moves = (kind: ItemKind) => isTravel(kind) || kind === "drive";

type Moving = Pick<Item, "kind" | "day" | "from" | "to" | "at" | "until" | "daysLater">;
const says = (text: string, name: string) => !!name && text.toLowerCase().includes(name.toLowerCase());

/** Whether something on the plan is for this leg: it goes on its days, and doesn't say it's between two other places. */
export function isFor(leg: Leg, i: Moving) {
  // A taxi is for a leg only when it says it goes to that stop. Most only go to the airport.
  if (!(moves(i.kind) || (isTaxi(i.kind) && says(i.to, leg.to))) || !i.day) return false;
  const lands = isTravel(i.kind) ? addDays(i.day, endsAfter(i)) : i.day;
  if (i.day > leg.last || lands < leg.first || (leg.idle && i.day >= leg.idle && lands < leg.day)) return false;
  if (!i.from || !i.to || says(i.to, leg.to) || says(i.from, leg.from)) return true;
  // The flight home can leave from another city than the last stop, and the one there can land in another than the first.
  const outside = (text: string) => !!leg.stops && !leg.stops.some((name) => says(text, name));
  return leg.key === "home" ? outside(i.to) : outside(i.from);
}

/** Whether something on the plan says itself that it goes to this leg's stop, wherever it's from. */
export const goesTo = (leg: Leg, i: Moving) => isFor(leg, i) && says(i.to, leg.to);

/** What's on the plan for a leg. */
export const onLeg = <I extends Item>(leg: Leg, items: I[]): I[] => items.filter((i) => !isIdea(i) && !isSkipped(i) && isFor(leg, i));

/** What something for a leg is called until someone names it. */
export function legName(kind: ItemKind, from: string, to: string) {
  const word = { flight: "Fly", train: "Train", bus: "Bus", boat: "Boat", drive: "Drive" }[kind as "flight"];
  if (!to) return `${word} home${from ? ` from ${from}` : ""}`;
  return from ? `${word} ${from} to ${to}` : `${word} to ${to}`;
}
