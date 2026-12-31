import type { Stop } from "./types.ts";

export const stopOn = (stops: Stop[] | undefined, day: string) => stops?.find((s) => s.firstDay <= day && day <= s.lastDay);

/** The heading over a day on the plan, where the stop changes: the stop it starts, or that no stop has these. */
export function headingFor(stops: Stop[] | undefined, days: string[], i: number): Stop | "between" | "after" | null {
  const here = stopOn(stops, days[i]!), before = i ? stopOn(stops, days[i - 1]!) : undefined;
  if (here) return here !== before ? here : null;
  if (!before) return null;
  return stops!.some((s) => s.firstDay > days[i]!) ? "between" : "after";
}

/** A tap on the trip's days while picking a stop's: the first day, then the last, which is the same day tapped twice. A span can't run over another stop's days. */
export function pickDays(from: string, to: string, day: string, others: Stop[]): { firstDay: string; lastDay: string } {
  const last = !!from && !to && day >= from && !others.some((s) => s.firstDay <= day && from <= s.lastDay);
  return last ? { firstDay: from, lastDay: day } : { firstDay: day, lastDay: "" };
}
