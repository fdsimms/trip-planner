// Moving the plan along when the trip's first day changes (the owner's choice, 1 January 2027, over leaving it where it was and only saying so). A planner is asked
// where they change the dates, before they save (over being asked after). What's booked stays on the days it's booked for, because only whoever they booked with
// can change that.
import { addDays, daysBetween } from "./dates.ts";
import type { Item, Job, Stay, Stop, Ticket, TimeChange } from "./types.ts";

type Dated = Pick<Item, "day" | "lastDay">;
interface Plan<I extends Dated, P, J> {
  startsOn: string | null; endsOn: string | null; items: I[]; stops?: Stop[]; dayNotes?: Record<string, string>; jobs?: J[]; people: P[]; timeChanges?: TimeChange[]; tickets?: Pick<Ticket, "itemId">[];
}
export interface Moved<I, P, J> {
  /** How many days later, below zero when it's earlier. */
  by: number;
  items: I[]; stops: Stop[]; notes: Record<string, string>; jobs: J[]; people: P[]; changes: TimeChange[];
  /** What's on the plan and booked, which keeps its day. */
  booked: I[];
}

/** Whether something on the plan has been booked, as far as anyone has said: it has a confirmation number or a ticket. */
const isBooked = (i: Pick<Item, "id" | "confirmation">, tickets: Pick<Ticket, "itemId">[] = []): boolean => !!i.confirmation || tickets.some((t) => t.itemId === i.id);

/** Everything on the days the trip has now, on the day it would have when the trip starts on `from`. Null when it starts on the same day. What was for before or after
 *  the trip keeps its day, such as a job to do by then. */
export function movedTo<I extends Dated & Pick<Item, "id" | "confirmation">, P extends { arrives: string | null; leaves: string | null }, J extends Pick<Job, "day">>(trip: Plan<I, P, J>, from: string): Moved<I, P, J> | null {
  const { startsOn, endsOn } = trip;
  if (!startsOn || !endsOn || !from || from === startsOn) return null;
  const by = from > startsOn ? daysBetween(startsOn, from).length - 1 : 1 - daysBetween(from, startsOn).length;
  const on = (day: string | null): day is string => !!day && day >= startsOn && day <= endsOn, to = <D extends string | null>(day: D) => (day ? addDays(day, by) : day) as D;
  const dated = trip.items.filter((i) => on(i.day));
  return {
    by,
    items: dated.filter((i) => !isBooked(i, trip.tickets)).map((i) => ({ ...i, day: to(i.day), lastDay: to(i.lastDay ?? null) })),
    booked: dated.filter((i) => isBooked(i, trip.tickets)),
    stops: (trip.stops ?? []).filter((s) => on(s.firstDay)).map((s) => ({ ...s, firstDay: to(s.firstDay), lastDay: to(s.lastDay) })),
    notes: Object.fromEntries(Object.entries(trip.dayNotes ?? {}).filter(([day]) => on(day)).map(([day, note]) => [to(day), note])),
    jobs: (trip.jobs ?? []).filter((j) => on(j.day)).map((j) => ({ ...j, day: to(j.day) })),
    people: trip.people.filter((p) => p.arrives || p.leaves).map((p) => ({ ...p, arrives: to(p.arrives), leaves: to(p.leaves) })),
    changes: (trip.timeChanges ?? []).map((c) => ({ ...c, from: to(c.from) })),
  };
}
/** Whether there's anything to ask about. */
export const movesAny = (m: Moved<unknown, unknown, unknown> | null): m is Moved<never, never, never> => !!m && !!(m.items.length || m.stops.length || Object.keys(m.notes).length || m.jobs.length || m.people.length);
/** Booked or not, a place keeps its nights. */
export const nightsKept = <S extends Pick<Stay, "checkIn" | "checkOut">>(stays: S[]): S[] => stays.filter((s) => s.checkIn && s.checkOut);
/** "7 days later". */
export const byText = (by: number): string => `${Math.abs(by)} ${Math.abs(by) === 1 ? "day" : "days"} ${by < 0 ? "earlier" : "later"}`;
