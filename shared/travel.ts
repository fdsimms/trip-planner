import { addDays } from "./dates.ts";
import { endsAfter } from "./flights.ts";
import { isIdea, isSkipped, sameTime, yourDay } from "./rules.ts";
import type { Away, Car, How, Item, Travel, Way } from "./types.ts";

export const HOW_NAMES: Record<How, string> = { fly: "Flying", drive: "Driving", ride: "Getting a ride", train: "By train", bus: "By bus", ferry: "By ferry", other: "Another way" };

export const onBoard = (car: Pick<Car, "driver" | "riders">): string[] => [...(car.driver ? [car.driver] : []), ...car.riders];
export const seatsLeft = (car: Pick<Car, "driver" | "riders" | "seats">): number => car.seats - onBoard(car).length;
/** Changing or taking off a car is for whoever added it, whoever drives it, and planners. */
export const mayChangeCar = (car: Pick<Car, "addedBy" | "driver">, me: string, planner: boolean): boolean => planner || car.addedBy === me || car.driver === me;
/** Who can be put down to drive. Only a planner puts someone else in the driver's seat, or takes them out of it. */
export const mayPickDriver = (was: string | null, now: string | null, me: string, planner: boolean): boolean => planner || was === now || ((!was || was === me) && (!now || now === me));

type Trip = { startsOn: string | null; endsOn: string | null; items: Item[]; travel?: Travel[] };
export interface Going { how: How; at: string | null; note: string; /** The flight on the plan this came from, when they haven't said. */ flight?: Item }

/**
 * How someone is getting there or home: what's been said, or else a flight on the plan on their first or last day. A flight
 * that people have said they're in for is theirs alone, and one nobody has is everyone's who hasn't turned it down.
 * Two at the same time are a choice, so neither counts until they're in for one.
 */
export function going(trip: Trip, person: Away & { id: string }, way: Way): Going | undefined {
  const said = trip.travel?.find((x) => x.personId === person.id && x.way === way);
  if (said) return said;
  // On a trip of one day there's no telling the flight there from the flight home.
  if (trip.startsOn === trip.endsOn) return;
  const day = way === "there" ? (person.arrives ?? trip.startsOn) : (person.leaves ?? trip.endsOn);
  if (!day) return;
  // There, it's the day a flight lands, which can be after the day it leaves. Home, it's the day it leaves.
  const onDay = (i: Item) => !isIdea(i) && !!i.day && (way === "there" ? addDays(i.day, endsAfter(i)) : i.day) === day;
  // Their first and last day are left out: an overnight flight leaves before they're there.
  const theirs = yourDay(trip.items.filter(onDay), { id: person.id, arrives: null, leaves: null }).mine.filter((i) => i.kind === "flight" && !isSkipped(i) && (i.in.includes(person.id) || !i.in.length));
  const flights = theirs.filter((i) => i.in.includes(person.id) || !theirs.some((o) => o !== i && sameTime(i, o)));
  // With a connection, it's the last one in and the first one out.
  const order = (i: Item) => (way === "there" ? i.until : i.at) ?? "";
  flights.sort((a, b) => order(a).localeCompare(order(b)));
  const flight = way === "there" ? flights.at(-1) : flights[0];
  return flight && { how: "fly", at: way === "there" ? flight.until : flight.at, note: "", flight };
}

export interface Leg<P> { day: string | null; at: string | null; how: How; people: P[] }
/** Who gets there (or leaves) when, soonest first, with those who come the same way at the same time together. */
export function legs<P extends Away & { id: string }>(trip: Trip & { people: P[] }, way: Way): { said: Leg<P>[]; quiet: P[] } {
  const said: Leg<P>[] = [], quiet: P[] = [];
  for (const p of trip.people) {
    const t = going(trip, p, way);
    if (!t) { quiet.push(p); continue; }
    const day = way === "there" ? (p.arrives ?? trip.startsOn) : (p.leaves ?? trip.endsOn);
    const same = said.find((l) => l.day === day && l.at === t.at && l.how === t.how);
    if (same) same.people.push(p);
    else said.push({ day, at: t.at, how: t.how, people: [p] });
  }
  const order = (l: Leg<P>) => `${l.day ?? ""} ${l.at ?? "99:99"}`;
  return { said: said.sort((a, b) => order(a).localeCompare(order(b))), quiet };
}
