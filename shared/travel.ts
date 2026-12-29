import type { Away, Car, How, Travel, Way } from "./types.ts";

export const HOW_NAMES: Record<How, string> = { fly: "Flying", drive: "Driving", ride: "Getting a ride", train: "By train", bus: "By bus", ferry: "By ferry", other: "Another way" };

export const onBoard = (car: Pick<Car, "driver" | "riders">): string[] => [...(car.driver ? [car.driver] : []), ...car.riders];
export const seatsLeft = (car: Pick<Car, "driver" | "riders" | "seats">): number => car.seats - onBoard(car).length;
/** Changing or taking off a car is for whoever added it, whoever drives it, and planners. */
export const mayChangeCar = (car: Pick<Car, "addedBy" | "driver">, me: string, planner: boolean): boolean => planner || car.addedBy === me || car.driver === me;
/** Who can be put down to drive. Only a planner puts someone else in the driver's seat, or takes them out of it. */
export const mayPickDriver = (was: string | null, now: string | null, me: string, planner: boolean): boolean => planner || was === now || ((!was || was === me) && (!now || now === me));

export interface Leg<P> { day: string | null; at: string | null; how: How; people: P[] }
/** Who gets there (or leaves) when, soonest first, with those who come the same way at the same time together. */
export function legs<P extends Away & { id: string }>(trip: { startsOn: string | null; endsOn: string | null; people: P[]; travel?: Travel[] }, way: Way): { said: Leg<P>[]; quiet: P[] } {
  const said: Leg<P>[] = [], quiet: P[] = [];
  for (const p of trip.people) {
    const t = trip.travel?.find((x) => x.personId === p.id && x.way === way);
    if (!t) { quiet.push(p); continue; }
    const day = way === "there" ? (p.arrives ?? trip.startsOn) : (p.leaves ?? trip.endsOn);
    const same = said.find((l) => l.day === day && l.at === t.at && l.how === t.how);
    if (same) same.people.push(p);
    else said.push({ day, at: t.at, how: t.how, people: [p] });
  }
  const order = (l: Leg<P>) => `${l.day ?? ""} ${l.at ?? "99:99"}`;
  return { said: said.sort((a, b) => order(a).localeCompare(order(b))), quiet };
}
