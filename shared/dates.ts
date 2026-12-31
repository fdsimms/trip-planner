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
/** Making one of these is most of the work of reading a clock, so each zone's is kept. */
const clocks = new Map<string, Intl.DateTimeFormat>();
function clockIn(zone: string): Intl.DateTimeFormat {
  let clock = clocks.get(zone);
  if (!clock) clocks.set(zone, (clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })));
  return clock;
}
/** The day and clock time ("14:05") in a time zone. With none, or one this device doesn't know, the device's own. */
export function nowIn(zone: string | undefined, at: Date): { day: string; time: string } {
  const own = { day: dayKey(at), time: `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}` };
  if (!zone) return own;
  try {
    const p = Object.fromEntries(clockIn(zone).formatToParts(at).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  } catch {
    return own;
  }
}
/** The day and time on the trip, for one person. Their first day is mostly getting there, so it goes by their phone's own clock, and the trip's zone starts
 *  the day after. It's the same for each change after that. A zone starts once the phone is in it, or, for one that doesn't change by itself, once that day has come in
 *  the zone they're leaving too: noon in Toronto is already tomorrow in Tokyo, with the flight still to come. A copy kept from before has no changes. */
export function tripNow(trip: { startsOn: string | null; timeZone?: string; timeChanges?: { from: string; zone: string }[] }, person: { arrives: string | null }, at: Date, /** The phone's zone, when it isn't this device's. */ phone?: string): { day: string; time: string } {
  const first = person.arrives ?? trip.startsOn;
  if (!first) return nowIn(trip.timeZone, at);
  const own = nowIn(phone, at), second = addDays(first, 1), clock = (n: { day: string; time: string }) => `${n.day} ${n.time}`;
  let now = own;
  for (const c of [{ from: second, zone: trip.timeZone }, ...(trip.timeChanges ?? [])]) {
    if (!c.zone) continue;
    const there = nowIn(c.zone, at), from = c.from > second ? c.from : second;
    // Going west, that day starts here first, so it has to be over here.
    const left = clock(now) > clock(there) ? now.day > from : now.day >= from;
    if (there.day >= from && (clock(own) === clock(there) || left)) now = there;
  }
  return now;
}
type Zoned = { timeZone?: string; timeChanges?: { from: string; zone: string }[] };
/** The trip's zone on one of its days, "" when nobody has said. On a day it changes, that's the new one. */
export const zoneOn = (trip: Zoned, day: string): string => (trip.timeZone ? (trip.timeChanges ?? []).filter((c) => c.from <= day).at(-1)?.zone ?? trip.timeZone : "");
/** The moment it's this day and time ("14:05") in a zone. */
export function momentIn(zone: string, day: string, time: string): Date {
  const [y, m, d] = day.split("-").map(Number), [h, min] = time.split(":").map(Number), want = Date.UTC(y, m - 1, d, h, min);
  let at = want;
  // The first try can be off by an hour next to a change of the clocks, and the second puts it right.
  for (let i = 0; i < 2; i++) {
    const there = nowIn(zone, new Date(at)), [ty, tm, td] = there.day.split("-").map(Number), [th, tmin] = there.time.split(":").map(Number);
    at += want - Date.UTC(ty, tm - 1, td, th, tmin);
  }
  return new Date(at);
}
/** When something was, on this device's own clock: "today at 9:40 AM", "yesterday at 9:40 AM" or "on July 12 at 9:40 AM". */
export function whenText(at: Date, now: Date): string {
  const { day, time } = nowIn(undefined, at), today = dayKey(now);
  return `${day === today ? "today" : day === addDays(today, -1) ? "yesterday" : `on ${dayText(day)}`} at ${timeText(time)}`;
}
/** "14:05" as "2:05 PM". */
export const timeText = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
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
/** "Tue, Feb 9", where there isn't room for more. */
export const shortDayText = (day: string) => `${weekdayName(day).slice(0, 3)}, ${MONTHS[asDate(day).getMonth()].slice(0, 3)} ${asDate(day).getDate()}`;
export const rangeText = (from: string, to: string) =>
  from === to ? dayText(from) : from.slice(0, 7) === to.slice(0, 7) ? `${dayText(from)} to ${asDate(to).getDate()}` : `${dayText(from)} to ${dayText(to)}`;
/** Days that follow each other, together: July 10 to 12, then July 15. `days` are in order. */
export const runs = (days: string[]): { from: string; to: string }[] => {
  const out: { from: string; to: string }[] = [];
  for (const d of days) { const last = out.at(-1); if (last && addDays(last.to, 1) === d) last.to = d; else out.push({ from: d, to: d }); }
  return out;
};
export const nightsBetween = (from: string, to: string) => Math.max(0, daysBetween(from, to).length - 1);
