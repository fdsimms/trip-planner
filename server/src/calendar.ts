import { endsAfter } from "../../shared/flights.ts";
import { addDays } from "../../shared/dates.ts";
import { APP_NAME } from "../../shared/app.ts";
import { isSkipped, staysHere, yourDay } from "../../shared/rules.ts";
import { HOW_NAMES, onBoard } from "../../shared/travel.ts";
import { STATUS_NAMES, type TripView } from "../../shared/types.ts";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
/** Lines over 75 bytes are folded, without cutting a letter in two. */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ch; } else cur += ch;
  }
  return [...out, cur].join("\r\n ");
};
const ymd = (d: string) => d.replaceAll("-", "");

/** The trip as a calendar file, with what this person is doing (yourDay). Times have no zone, so 9:00 is 9:00 wherever the phone is: that's what a plan means. */
export function calendarFile(trip: TripView, stamp: Date): string {
  const now = stamp.toISOString().replace(/[-:]|\.\d+/g, "");
  const ev = (id: string, title: string, when: string[], place: string, note: string) =>
    ["BEGIN:VEVENT", `UID:${id}@trip-planner`, `DTSTAMP:${now}`, ...when, `SUMMARY:${esc(title)}`, ...(place ? [`LOCATION:${esc(place)}`] : []), ...(note ? [`DESCRIPTION:${esc(note)}`] : []), "END:VEVENT"];
  const days = (from: string, to: string) => [`DTSTART;VALUE=DATE:${ymd(from)}`, `DTEND;VALUE=DATE:${ymd(to)}`];
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${APP_NAME}//EN`, "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(trip.title)}`];
  const me = trip.people.find((p) => p.id === trip.me)!;
  for (const s of trip.stays) if (s.booked && s.checkIn && s.checkOut && staysHere(s, me)) lines.push(...ev(s.id, `Staying at ${s.title}`, days(me.arrives && me.arrives > s.checkIn ? me.arrives : s.checkIn, me.leaves && me.leaves < s.checkOut ? me.leaves : s.checkOut), s.address || s.town, [s.checkInFrom && `Check in from ${s.checkInFrom}`, s.checkOutBy && `Check out by ${s.checkOutBy}`, s.doorCode && `Door code: ${s.doorCode}`, s.arriveNote, s.leaveNote && `Before you leave: ${s.leaveNote}`, s.confirmation && `Confirmation: ${s.confirmation}`].filter(Boolean).join("\n")));
  for (const i of yourDay(trip.items, me, trip.people).mine) {
    if (!i.day || isSkipped(i)) continue;
    const time = (day: string, t: string) => `${ymd(day)}T${t.replace(":", "")}00`;
    const end = i.until && i.at ? { day: i.lastDay ?? addDays(i.day, endsAfter(i)), at: i.until } : null;
    const when = !i.at || (i.lastDay && !end) ? days(i.day, addDays(i.lastDay ?? i.day, 1)) : [`DTSTART:${time(i.day, i.at)}`, end && time(end.day, end.at) > time(i.day, i.at) ? `DTEND:${time(end.day, end.at)}` : "DURATION:PT1H"];
    lines.push(...ev(i.id, i.status === "firm" ? i.title : `${i.title} (${STATUS_NAMES[i.status].toLowerCase()})`, when, i.place, [[i.from, i.to].filter(Boolean).join(" to "), [i.airline, i.flightNumber].filter(Boolean).join(" "), i.note, i.confirmation && `Confirmation: ${i.confirmation}`, i.url].filter(Boolean).join("\n")));
  }
  // What they've said themselves. One read off the plan is in the calendar already, as that thing.
  for (const t of trip.travel ?? []) {
    const day = t.way === "there" ? (me.arrives ?? trip.startsOn) : (me.leaves ?? trip.endsOn);
    if (t.personId !== me.id || !day) continue;
    const when = !t.at ? days(day, addDays(day, 1)) : [`DTSTART:${ymd(day)}T${t.at.replace(":", "")}00`, "DURATION:PT1H"];
    lines.push(...ev(`${t.way}-${me.id}`, `${t.way === "there" ? "Getting there" : "Going home"}: ${HOW_NAMES[t.how].toLowerCase()}`, when, "", t.note));
  }
  // A car has no day of its own, so it's on the first one they're there.
  const first = me.arrives ?? trip.startsOn;
  const name = (id: string) => trip.people.find((p) => p.id === id)?.name ?? "";
  for (const c of trip.cars ?? []) if (first && onBoard(c).includes(me.id)) lines.push(...ev(c.id, `Your car: ${c.title}`, days(first, addDays(first, 1)), "", [c.driver ? `${name(c.driver)} is driving` : "No driver yet", c.note].filter(Boolean).join("\n")));
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
