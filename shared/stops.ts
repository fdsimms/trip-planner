import { nowIn } from "./dates.ts";
import type { Stop, TripView } from "./types.ts";

export const stopOn = (stops: Stop[] | undefined, day: string) => stops?.find((s) => s.firstDay <= day && day <= s.lastDay);

/** The day and time where the group is: by the stop's time zone when they're on a day of one that has its own. */
export function thereNow(trip: Pick<TripView, "timeZone" | "stops">, at: Date): { day: string; time: string } {
  for (const s of trip.stops ?? []) {
    if (!s.timeZone) continue;
    const there = nowIn(s.timeZone, at);
    if (stopOn([s], there.day)) return there;
  }
  return nowIn(trip.timeZone, at);
}

/** The heading over a day on the plan, where the stop changes: the stop it starts, or that no stop has these. */
export function headingFor(stops: Stop[] | undefined, days: string[], i: number): Stop | "between" | "after" | null {
  const here = stopOn(stops, days[i]!), before = i ? stopOn(stops, days[i - 1]!) : undefined;
  if (here) return here !== before ? here : null;
  if (!before) return null;
  return stops!.some((s) => s.firstDay > days[i]!) ? "between" : "after";
}
