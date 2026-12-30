// Days are written "2027-07-10" everywhere. They're calendar days, not moments: never cut one out of toISOString().

export const isDay = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return dayKey(asDate(s)) === s;
};
export const asDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The day and clock time ("14:05") in a time zone. With none, or one this device doesn't know, the device's own. */
export function nowIn(zone: string | undefined, at: Date): { day: string; time: string } {
  const own = { day: dayKey(at), time: `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}` };
  if (!zone) return own;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  } catch {
    return own;
  }
}
/** The day and time on the trip: in the zone of the last change whose day has come there, and otherwise in the first. A copy kept from before has no changes. */
export function tripNow(trip: { timeZone?: string; timeChanges?: { from: string; zone: string }[] }, at: Date): { day: string; time: string } {
  let now = nowIn(trip.timeZone, at);
  for (const c of trip.timeChanges ?? []) {
    const there = nowIn(c.zone, at);
    if (there.day >= c.from) now = there;
  }
  return now;
}
/** What a zone is called in a sentence: "America/Mexico_City" is "Mexico City". */
export const zoneCity = (zone: string) => zone.split("/").at(-1)!.replaceAll("_", " ");
export const addDays = (day: string, n: number) => {
  const d = asDate(day);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
/** Every day from one to the other, both included. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekdayName = (day: string) => WEEKDAYS[asDate(day).getDay()];
/** "October 2027". */
export const monthText = (day: string) => `${MONTHS[asDate(day).getMonth()]} ${day.slice(0, 4)}`;
export const dayText = (day: string) => `${MONTHS[asDate(day).getMonth()]} ${asDate(day).getDate()}`;
export const weekdayText = (day: string) => `${weekdayName(day)}, ${dayText(day)}`;
export const rangeText = (from: string, to: string) =>
  from === to ? dayText(from) : from.slice(0, 7) === to.slice(0, 7) ? `${dayText(from)} to ${asDate(to).getDate()}` : `${dayText(from)} to ${dayText(to)}`;
/** Days that follow each other, together: July 10 to 12, then July 15. `days` are in order. */
export const runs = (days: string[]): { from: string; to: string }[] => {
  const out: { from: string; to: string }[] = [];
  for (const d of days) { const last = out.at(-1); if (last && addDays(last.to, 1) === d) last.to = d; else out.push({ from: d, to: d }); }
  return out;
};
export const nightsBetween = (from: string, to: string) => Math.max(0, daysBetween(from, to).length - 1);
