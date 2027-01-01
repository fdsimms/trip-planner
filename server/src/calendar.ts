import { arrivesWord, endsAfter, isTaxi, isTravel } from "../../shared/flights.ts";
import { addDays, daysBetween, momentIn, timeText, weekdayText, zoneCity, zoneOn } from "../../shared/dates.ts";
import { APP_NAME } from "../../shared/app.ts";
import { isSkipped, staysHere, yourDay } from "../../shared/rules.ts";
import { forSome } from "../../shared/sending.ts";
import { jobsOn } from "../../shared/jobs.ts";
import { HOW_NAMES, onBoard } from "../../shared/travel.ts";
import { STATUS_NAMES, type Item, type Person, type TripView } from "../../shared/types.ts";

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
const utc = (at: Date) => at.toISOString().replace(/[-:]|\.\d+/g, "");

type Clock = { day: string; at: string };
/** The zone each thing on the plan starts and ends in, "" for the clock of whatever phone it's on. Getting there starts at home, and going home ends there, and
 *  nobody has said which zone that is. On a day the zone changes, everything up to the flight that changes it is still in the one before. */
function zonesOf(trip: TripView, me: Person, mine: Item[]) {
  const [first, last] = [me.arrives ?? trip.startsOn, me.leaves ?? trip.endsOn];
  const crossing = (day: string) => {
    if (!(trip.timeChanges ?? []).some((c) => c.from === day)) return undefined;
    const going = mine.filter((i) => i.day === day && i.at && isTravel(i.kind));
    return going.find((i) => i.kind === "flight") ?? going[0];
  };
  return (i: Item, end: Clock | null): { from: string; to: string } => {
    if (isTravel(i.kind) && i.day === first) return { from: "", to: "" };
    const over = crossing(i.day!);
    const from = over && i.at! <= over.at! ? zoneOn(trip, addDays(i.day!, -1)) : zoneOn(trip, i.day!);
    if (isTravel(i.kind) && i.day === last) return { from, to: "" };
    return { from, to: !end || (over && i !== over && end.day === i.day && end.at <= over.at!) ? from : zoneOn(trip, end.day) };
  };
}

const START = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${APP_NAME}//EN`, "CALSCALE:GREGORIAN"];
const written = (lines: string[]) => [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
const event = (now: string) => (id: string, title: string, when: string[], place: string, note: string) =>
  ["BEGIN:VEVENT", `UID:${id}@trip-planner`, `DTSTAMP:${now}`, ...when, `SUMMARY:${esc(title)}`, ...(place ? [`LOCATION:${esc(place)}`] : []), ...(note ? [`DESCRIPTION:${esc(note)}`] : []), "END:VEVENT"];
const days = (from: string, to: string) => [`DTSTART;VALUE=DATE:${ymd(from)}`, `DTEND;VALUE=DATE:${ymd(to)}`];
/** One thing on the plan, as an event: what it's called, when it is, and what's said about that. */
function planned(i: Item, zoneFor: ReturnType<typeof zonesOf>) {
  const day = i.day!, time = (day: string, t: string) => `${ymd(day)}T${t.replace(":", "")}00`;
  const end = i.until && i.at ? { day: i.lastDay ?? addDays(day, endsAfter(i)), at: i.until } : null;
  const zone = i.at ? zoneFor(i, end) : { from: "", to: "" }, start = i.at && zone.from ? momentIn(zone.from, day, i.at) : null;
  // A flight home lands on a clock nobody has said the zone of, so it's as long as the two clocks make it look, like on a ticket.
  const over = start && end ? (zone.to ? momentIn(zone.to, end.day, end.at) : momentIn(zone.from, end.day, end.at)) : null;
  const ends = start ? (over && over > start ? `DTEND:${utc(over)}` : "") : end && time(end.day, end.at) > time(day, i.at!) ? `DTEND:${time(end.day, end.at)}` : "";
  const when = !i.at || (i.lastDay && !end) ? days(day, addDays(i.lastDay ?? day, 1)) : [`DTSTART:${start ? utc(start) : time(day, i.at)}`, ends || "DURATION:PT1H"];
  // Said in words too, because a calendar shows times on the clock of the phone it's on.
  const said = [start && `${timeText(i.at!)}, ${zoneCity(zone.from)} time`, isTravel(i.kind) && end && `${arrivesWord(i.kind)}s ${end.day === day ? "" : `${weekdayText(end.day)} `}at ${timeText(end.at)}`, /* A ride's name says both already. */ ...(isTaxi(i.kind) ? [] : [[i.from, i.to].filter(Boolean).join(" to "), [i.airline, i.flightNumber].filter(Boolean).join(" ")])];
  return { title: i.status === "firm" ? i.title : `${i.title} (${STATUS_NAMES[i.status].toLowerCase()})`, when, said };
}

/** The trip as a calendar file, with what this person is doing (yourDay). A thing on the plan is at 9:00 where it happens. Where the trip's time zone is known that's
 *  written as the moment it is, or a calendar kept online (Google's) would take it as 9:00 at home. Without one, it has no zone, and is 9:00 wherever the phone is. */
export function calendarFile(trip: TripView, stamp: Date, /** A link leaves out what gets someone in, because a company that runs a calendar reads it. */ as: "file" | "link"): string {
  const secret = as === "file";
  const now = utc(stamp);
  const ev = event(now);
  const lines = [...START, `X-WR-CALNAME:${esc(trip.title)}`, ...(secret ? [] : ["REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"])];
  const me = trip.people.find((p) => p.id === trip.me)!;
  for (const s of trip.stays) if (s.booked && s.checkIn && s.checkOut && staysHere(s, me)) lines.push(...ev(s.id, `Staying at ${s.title}`, days(me.arrives && me.arrives > s.checkIn ? me.arrives : s.checkIn, me.leaves && me.leaves < s.checkOut ? me.leaves : s.checkOut), s.address || s.town, [s.checkInFrom && `Check in from ${s.checkInFrom}`, s.checkOutBy && `Check out by ${s.checkOutBy}`, secret && s.doorCode && `Door code: ${s.doorCode}`, secret && s.arriveNote, !secret && (s.doorCode || s.arriveNote) && `How to get in is in ${APP_NAME}.`, s.leaveNote && `Before you leave: ${s.leaveNote}`, secret && s.confirmation && `Confirmation: ${s.confirmation}`].filter(Boolean).join("\n")));
  const mine = yourDay(trip.items, me, trip.people).mine, zoneFor = zonesOf(trip, me, mine);
  for (const i of mine) {
    if (!i.day || isSkipped(i)) continue;
    const { title, when, said } = planned(i, zoneFor);
    lines.push(...ev(i.id, title, when, i.place, [...said, i.note, secret && i.confirmation && `Confirmation: ${i.confirmation}`, i.url].filter(Boolean).join("\n")));
  }
  // Their jobs on a day of the trip.
  for (const j of trip.startsOn && trip.endsOn ? daysBetween(trip.startsOn, trip.endsOn).flatMap((d) => jobsOn(trip, me.id, d)) : []) {
    const zone = zoneOn(trip, j.day!), when = !j.at ? days(j.day!, addDays(j.day!, 1)) : [`DTSTART:${zone ? utc(momentIn(zone, j.day!, j.at)) : `${ymd(j.day!)}T${j.at.replace(":", "")}00`}`, "DURATION:PT1H"];
    if (!j.done) lines.push(...ev(`job-${j.id}`, `Your job: ${j.title}`, when, "", [j.at && zone && `${timeText(j.at)}, ${zoneCity(zone)} time`, j.note].filter(Boolean).join("\n")));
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
  return written(lines);
}

/** One thing on the plan by itself, for somebody's own calendar, who may not be on the trip: no confirmation number, and no note or link, which can have one in it. */
export function oneEvent(trip: TripView, i: Item, stamp: Date): string {
  const me = trip.people.find((p) => p.id === trip.me)!, on = i.in.includes(me.id) ? me : trip.people.find((p) => i.in.includes(p.id)) ?? me, some = forSome(trip, i);
  const { title, when, said } = planned(i, zonesOf(trip, on, [...yourDay(trip.items, on, trip.people).mine.filter((o) => o.id !== i.id), i]));
  return written([...START, ...event(utc(stamp))(i.id, title, when, i.place, [...said, some && `Who: ${some}`].filter(Boolean).join("\n"))]);
}
