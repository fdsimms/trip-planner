import { dayText, timeText, weekdayText } from "./dates.ts";
import { isOver } from "./when.ts";
import type { Job, TripView } from "./types.ts";

// A job is something one person has to do for the others ("Ask the host about parking"). What has to be booked, brought or bought is on the lists it was
// always on. Jobs are for everyone to see, unlike someone's own to-dos. A planner can give one to anybody, and it's theirs right away, though they can say
// they can't (the owner's choice, 31 December 2026, over asking them first). Each person's own are a list on their Home, under the yellow card (the
// owner's choice, the same day, over a job taking its turn as that card, where one due in two weeks would sit in front of what needs an answer now).

type Dated = Pick<TripView, "startsOn" | "endsOn">;
const onTrip = (trip: Dated, day: string): boolean => !!trip.startsOn && !!trip.endsOn && day >= trip.startsOn && day <= trip.endsOn;

/** When it has to be done: on its day when that's a day of the trip, and otherwise by then. "" when nobody has said. */
export function jobWhen(trip: Dated, j: Pick<Job, "day" | "at">, today?: string): string {
  if (!j.day) return "";
  const at = j.at ? ` at ${timeText(j.at)}` : "";
  if (j.day === today) return `Today${at}`;
  return `${onTrip(trip, j.day) ? "" : "By "}${weekdayText(j.day)}${at}`;
}
export const isLate = (j: Pick<Job, "day" | "done">, today: string): boolean => !j.done && !!j.day && j.day < today;
/** The same, but one whose day has passed says so. */
export const jobDue = (trip: Dated, j: Pick<Job, "day" | "at" | "done">, today: string): string => (isLate(j, today) ? `Was due ${dayText(j.day!)}` : jobWhen(trip, j, today));

/** Soonest first, and last the ones with no day. */
export const inOrder = (jobs: Job[]): Job[] => [...jobs].sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999") || (a.at ?? "99").localeCompare(b.at ?? "99"));

/** What someone still has to do. Once the trip is over, that's only what was meant for after it. */
export const jobsLeft = (trip: Pick<TripView, "jobs"> & Dated, person: string, today: string): Job[] =>
  inOrder((trip.jobs ?? []).filter((j) => j.who === person && !j.done && (!isOver(trip, today) || (!!j.day && j.day > trip.endsOn!))));

/** What's on someone's plan for a day of the trip, done or not. */
export const jobsOn = (trip: Pick<TripView, "jobs"> & Dated, person: string, day: string): Job[] =>
  onTrip(trip, day) ? inOrder((trip.jobs ?? []).filter((j) => j.who === person && j.day === day)) : [];

export const nobodyDoes = (j: Pick<Job, "who" | "done">): boolean => !j.who && !j.done;
/** Somebody was going to, and isn't anymore: they said they can't, or they aren't coming. For a planner to sort out. */
export const fellThrough = (j: Pick<Job, "who" | "done" | "leftBy" | "cant">): boolean => nobodyDoes(j) && (!!j.leftBy || !!j.cant);

/** What it says and when it's for. Whoever is doing it can't change what they were asked. */
export const mayChangeJob = (j: Pick<Job, "addedBy">, me: string, planner: boolean): boolean => planner || j.addedBy === me;
/** A planner checks it off for whoever doesn't use the app. */
export const mayCheckJob = (j: Pick<Job, "who">, me: string, planner: boolean): boolean => planner || j.who === me;
