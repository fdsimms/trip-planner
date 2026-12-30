import { changed } from "./edits.ts";
import { addDays } from "./dates.ts";
import { endsAfter } from "./flights.ts";
import { sameTime, theirTravel } from "./rules.ts";
import type { Away, Car, How, Item, Travel, Way } from "./types.ts";

export const HOW_NAMES: Record<How, string> = { fly: "Flying", drive: "Driving", ride: "Getting a ride", train: "By train", bus: "By bus", ferry: "By ferry", other: "Another way" };

export const onBoard = (car: Pick<Car, "driver" | "riders">): string[] => [...(car.driver ? [car.driver] : []), ...car.riders];
export const seatsLeft = (car: Pick<Car, "driver" | "riders" | "seats">): number => car.seats - onBoard(car).length;
/** Changing or taking off a car is for whoever added it, whoever drives it, and planners. */
export const mayChangeCar = (car: Pick<Car, "addedBy" | "driver">, me: string, planner: boolean): boolean => planner || car.addedBy === me || car.driver === me;
/** Who can be put down to drive. Only a planner puts someone else in the driver's seat, or takes them out of it. */
export const mayPickDriver = (was: string | null, now: string | null, me: string, planner: boolean): boolean => planner || was === now || ((!was || was === me) && (!now || now === me));

type Trip = { startsOn: string | null; endsOn: string | null; items: Item[]; travel?: Travel[] };
export interface Going { how: How; /** The day they get there, or leave. */ day: string | null; at: string | null; note: string; /** What on the plan this came from, when they haven't said. */ from?: Item }

const HOW_OF: Partial<Record<Item["kind"], How>> = { flight: "fly", train: "train", bus: "bus", boat: "ferry" };

/**
 * How someone is getting there or home, and on which day: what's been said, or else a flight, train, bus or boat on the plan on their first or last day.
 * One that people have said they're in for is theirs alone, and one nobody has is everyone's who hasn't turned it down.
 * Two at the same time are a choice, so neither counts until they're in for one.
 */
export function going(trip: Trip, person: Away & { id: string }, way: Way): Going | undefined {
  const there = way === "there";
  const own = there ? person.arrives : person.leaves, edge = own ?? (there ? trip.startsOn : trip.endsOn);
  const said = trip.travel?.find((x) => x.personId === person.id && x.way === way);
  if (said) return { ...said, day: edge };
  // On a trip of one day there's no telling the way there from the way home.
  if (!edge || trip.startsOn === trip.endsOn) return;
  const theirs = theirTravel(trip.items, person);
  const taken = theirs.filter((i) => i.in.includes(person.id) || !theirs.some((o) => o !== i && sameTime(i, o)));
  const lands = (i: Item) => addDays(i.day!, endsAfter(i));
  // There, it's the day and time it arrives. Home, it's when it leaves. With a connection, it's the last one in and the first one out.
  const dayOf = (i: Item) => (there ? lands(i) : i.day!);
  const order = (i: Item) => `${dayOf(i)} ${(there ? i.until : i.at) ?? ""}`;
  const pick = (from: Item[]) => from.sort((a, b) => order(a).localeCompare(order(b))).at(there ? -1 : 0);
  let one = pick(taken.filter((i) => dayOf(i) === edge));
  if (!own) {
    // They haven't said which day, so it can be an overnight one that leaves on the trip's first day, or that lands on its last. After a flight in,
    // a night train is the trip and not the way there, so only one of the same kind counts as a connection.
    const night = pick(taken.filter((i) => (there ? i.day === edge && lands(i) > edge : i.day! < edge && lands(i) === edge)));
    if (night && (!one || one.kind === night.kind)) one = pick(taken.filter((i) => i.kind === night.kind && dayOf(i) === dayOf(night)));
  }
  return one && { how: HOW_OF[one.kind]!, day: dayOf(one), at: there ? one.until : one.at, note: "", from: one };
}

export interface Leg<P> { day: string | null; at: string | null; how: How; /** Read off the plan: they haven't said it themselves. */ planned: boolean; people: P[] }
/** Who gets there (or leaves) when, soonest first, with those who come the same way at the same time together. */
export function legs<P extends Away & { id: string }>(trip: Trip & { people: P[] }, way: Way): { said: Leg<P>[]; quiet: P[] } {
  const said: Leg<P>[] = [], quiet: P[] = [];
  for (const p of trip.people) {
    const t = going(trip, p, way);
    if (!t) { quiet.push(p); continue; }
    const planned = !!t.from;
    const same = said.find((l) => l.day === t.day && l.at === t.at && l.how === t.how && l.planned === planned);
    if (same) same.people.push(p);
    else said.push({ day: t.day, at: t.at, how: t.how, planned, people: [p] });
  }
  const order = (l: Leg<P>) => `${l.day ?? ""} ${l.at ?? "99:99"}`;
  return { said: said.sort((a, b) => order(a).localeCompare(order(b))), quiet };
}

/** What's sent about a way there or home, with what's there `now` kept wherever it wasn't changed on the page. Only the page says what it `was`. */
export function travelNow(sent: Record<string, unknown>, now: Travel | undefined): Record<string, unknown> {
  const { was, ...rest } = sent;
  return now && was && typeof was === "object" ? { ...now, ...changed<Record<string, unknown>>(was, rest) } : rest;
}
