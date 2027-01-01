import { changed } from "./edits.ts";
import { addDays } from "./dates.ts";
import { endsAfter } from "./flights.ts";
import { hasLeft, inOrder, sameTime, theirTravel } from "./rules.ts";
import type { Away, Car, How, Item, Travel, Way } from "./types.ts";

export const HOW_NAMES: Record<How, string> = { fly: "Flying", drive: "Driving", ride: "Getting a ride", train: "By train", bus: "By bus", ferry: "By ferry", other: "Another way" };

export const onBoard = (car: Pick<Car, "driver" | "riders">): string[] => [...(car.driver ? [car.driver] : []), ...car.riders];
type Someone = Away & { id: string };
const gone = (people: Someone[], day: string) => (id: string) => people.some((p) => p.id === id && hasLeft(p, day));
/** Who's in a car on a day. Someone who has gone home isn't anymore. They're kept in it, for if their days change back. */
export const stillIn = (car: Pick<Car, "driver" | "riders">, people: Someone[], day: string): string[] => { const left = gone(people, day); return onBoard(car).filter((id) => !left(id)); };
/** The driver's seat is theirs until somebody else is put down to drive, because the car may have gone with them. */
export const seatsTaken = (car: Pick<Car, "driver" | "riders">, people: Someone[], day: string): number => (car.driver ? 1 : 0) + stillIn({ driver: null, riders: car.riders }, people, day).length;
export const seatsLeft = (car: Pick<Car, "driver" | "riders" | "seats">, people: Someone[], day: string): number => Math.max(0, car.seats - seatsTaken(car, people, day));
/** Who's driving, for a day. */
export function drivingText(car: Pick<Car, "driver">, people: (Someone & { name: string })[], day: string): string {
  const p = people.find((x) => x.id === car.driver);
  return !car.driver ? "No driver yet" : !p ? "Someone is driving" : hasLeft(p, day) ? `${p.name} was driving, and has left` : `${p.name} is driving`;
}
/** Changing or taking off a car is for whoever added it, whoever drives it, and planners. */
export const mayChangeCar = (car: Pick<Car, "addedBy" | "driver">, me: string, planner: boolean): boolean => planner || car.addedBy === me || car.driver === me;
/** Who can be put down to drive. Only a planner puts someone else in the driver's seat, or takes them out of it. */
export const mayPickDriver = (was: string | null, now: string | null, me: string, planner: boolean): boolean => planner || was === now || ((!was || was === me) && (!now || now === me));

type Trip = { startsOn: string | null; endsOn: string | null; items: Item[]; travel?: Travel[] };
export interface Going { how: How; /** The day they get there, or leave. */ day: string | null; at: string | null; note: string; /** What on the plan this came from, when they haven't said. */ from?: Item }

export const HOW_OF: Partial<Record<Item["kind"], How>> = { flight: "fly", train: "train", bus: "bus", boat: "ferry" };

/** What someone is on: one that people have said they're in for is theirs alone, and one nobody has is everyone's who hasn't turned it down.
 *  Two at the same time are a choice, so neither counts until they're in for one. */
export function aboard(items: Item[], person: Someone): Item[] {
  const theirs = theirTravel(items, person);
  return theirs.filter((i) => i.in.includes(person.id) || !theirs.some((o) => o !== i && sameTime(i, o)));
}
const byCar = (how: How) => how === "ride" || how === "drive";
/** The car someone is getting there or home in, when that's how they're going. A van that its driver only picks up after flying in isn't it. */
export function carFor(trip: Trip & { people: Someone[]; /** A copy kept on a phone from before has none. */ cars?: Car[] }, person: string, way: Way, how: How): Car | undefined {
  if (!byCar(how)) return;
  return trip.cars?.find((c) => {
    const driver = c.driver !== person && trip.people.find((p) => p.id === c.driver);
    return onBoard(c).includes(person) && (!driver || byCar(going(trip, driver, way)?.how ?? "drive"));
  });
}

/**
 * How someone is getting there or home, and on which day: what's been said, or else a flight, train, bus or boat on the plan on their first or last day (`aboard`).
 */
export function going(trip: Trip, person: Away & { id: string }, way: Way): Going | undefined {
  const there = way === "there";
  const own = there ? person.arrives : person.leaves, edge = own ?? (there ? trip.startsOn : trip.endsOn);
  const said = trip.travel?.find((x) => x.personId === person.id && x.way === way);
  if (said) return { ...said, day: edge };
  // On a trip of one day there's no telling the way there from the way home.
  if (!edge || trip.startsOn === trip.endsOn) return;
  const taken = aboard(trip.items, person);
  const lands = (i: Item) => addDays(i.day!, endsAfter(i));
  // There, it's the day and time it arrives. Home, it's when it leaves. With a connection, it's the last one in and the first one out.
  const dayOf = (i: Item) => (there ? lands(i) : i.day!);
  const order = (i: Item) => `${lands(i)} ${i.until ?? ""}`;
  const pick = (from: Item[]) => (there ? [...from].sort((a, b) => order(a).localeCompare(order(b))).at(-1) : inOrder(from)[0]);
  let one = pick(taken.filter((i) => dayOf(i) === edge));
  if (!own) {
    // They haven't said which day, so it can be an overnight one that leaves on the trip's first day, or that lands on its last. After a flight in,
    // a night train is the trip and not the way there, so only one of the same kind counts as a connection.
    const night = pick(taken.filter((i) => (there ? i.day === edge && lands(i) > edge : i.day! < edge && lands(i) === edge)));
    if (night && (!one || one.kind === night.kind)) one = pick(taken.filter((i) => i.kind === night.kind && dayOf(i) === dayOf(night)));
  }
  return one && { how: HOW_OF[one.kind]!, day: dayOf(one), at: there ? one.until : one.at, note: "", from: one };
}

export interface OwnWay { way: Way; at: string | null; title: string; how: string; note: string }
/** How someone gets there or home on this day, as they said it under Travel. What's read off the plan is on that day already. */
export function ownWay(trip: Trip & { people: (Someone & { name: string })[]; /** A copy kept on a phone from before has none. */ cars?: Car[] }, person: Someone, way: Way, day: string): OwnWay | null {
  const g = going(trip, person, way);
  if (!g || g.from || g.day !== day) return null;
  const car = carFor(trip, person.id, way, g.how);
  const driver = car?.driver && car.driver !== person.id ? trip.people.find((p) => p.id === car.driver) : undefined;
  return { way, at: g.at, title: way === "there" ? "You get there" : "You leave for home", how: driver ? `Riding with ${driver.name}` : HOW_NAMES[g.how], note: g.note };
}

export interface Leg<P> { day: string | null; at: string | null; how: How; /** Read off the plan: they haven't said it themselves. */ planned: boolean; people: P[]; /** What they said about it, each by whose it is. */ notes: { id: string; text: string }[] }
/** Who gets there (or leaves) when, soonest first, with those who come the same way at the same time together. */
export function legs<P extends Away & { id: string }>(trip: Trip & { people: P[] }, way: Way): { said: Leg<P>[]; quiet: P[] } {
  const said: Leg<P>[] = [], quiet: P[] = [];
  for (const p of trip.people) {
    const t = going(trip, p, way);
    if (!t) { quiet.push(p); continue; }
    const planned = !!t.from;
    const notes = t.note ? [{ id: p.id, text: t.note }] : [];
    const same = said.find((l) => l.day === t.day && l.at === t.at && l.how === t.how && l.planned === planned);
    if (same) { same.people.push(p); same.notes.push(...notes); }
    else said.push({ day: t.day, at: t.at, how: t.how, planned, people: [p], notes });
  }
  const order = (l: Leg<P>) => `${l.day ?? ""} ${l.at ?? "99:99"}`;
  return { said: said.sort((a, b) => order(a).localeCompare(order(b))), quiet };
}

/** What's sent about a way there or home, with what's there `now` kept wherever it wasn't changed on the page. Only the page says what it `was`. */
export function travelNow(sent: Record<string, unknown>, now: Travel | undefined): Record<string, unknown> {
  const { was, ...rest } = sent;
  return now && was && typeof was === "object" ? { ...now, ...changed<Record<string, unknown>>(was, rest) } : rest;
}
