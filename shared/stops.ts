import type { Stop } from "./types.ts";

export const stopOn = (stops: Stop[] | undefined, day: string) => stops?.find((s) => s.firstDay <= day && day <= s.lastDay);

/** The heading over a day on the plan, where the stop changes: the stop it starts, or that no stop has these. */
export function headingFor(stops: Stop[] | undefined, days: string[], i: number): Stop | "between" | "after" | null {
  const here = stopOn(stops, days[i]!), before = i ? stopOn(stops, days[i - 1]!) : undefined;
  if (here) return here !== before ? here : null;
  if (!before) return null;
  return stops!.some((s) => s.firstDay > days[i]!) ? "between" : "after";
}
