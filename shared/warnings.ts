import { payers } from "./asked.ts";
import { addDays, dayText, daysBetween, momentIn, nowIn, rangeText, timeText, weekdayText, zoneOn } from "./dates.ts";
import { arrivesWord, EARLY, endsAfter, isTaxi, isTravel, leavesFrom } from "./flights.ts";
import { BEFORE_DAWN, cityOf, longText } from "./leaving.ts";
import { isMapLink, spotIn } from "./maps.ts";
import type { Spot } from "./places.ts";
import { inOrder, leavesHome, nightAboard, sameTime, share, sleepers, sleepsOn, stayOn, theirTravel, yourDay } from "./rules.ts";
import type { Item, ItemKind, Leave, Person, Stay, TripView, Warning } from "./types.ts";

// When to leave for a flight, and what looks like a mistake about getting around (design A and 1, web/src/Warnings.tsx and
// web/src/Leaving.tsx). What isn't known never makes a warning.

/** Somewhere that was found, with the clock there. `name` is for a maps app. */
export interface Place extends Spot { zone: string; name: string }
/** Where things are and how far apart (server/src/drives.ts). Undefined is that it hasn't been looked up yet, and null that it couldn't be found. */
export interface Lookups {
  /** An airport, by its code or its town. `near` is where they are, since there's more than one Portland. */
  airport: (words: string, near: Spot | null) => Place | null;
  place: (words: string, near: Spot | null) => Place | null | undefined;
  zone: (at: Spot) => string | null | undefined;
  /** Minutes of driving. */
  drive: (from: Spot, to: Spot) => number | null | undefined;
}
type Trip = Pick<TripView, "me" | "startsOn" | "endsOn" | "people" | "stays" | "items" | "timeZone" | "timeChanges" | "dates" | "costs" | "planned" | "home">;
type Maybe = Place | null | undefined;
type Near = Spot | null | undefined;

/** More driving than this makes leaving in the middle of the night worth asking about. */
const FAR = 45;
/** In bed after this isn't what anyone meant. */
const TOO_LATE = "01:00";
/** Something on until then still leaves them a night to sleep somewhere. */
const SMALL_HOURS = "04:00";
/** The least time between two flights. */
const CONNECTION = 60;
/** How long it takes to get out of an airport. */
const OUT = 45;
const PLANE: Partial<Record<ItemKind, string>> = { flight: "plane", train: "train", bus: "bus", boat: "boat" };

const MINUTE = 60_000;
/** Working one out takes a while, and the same few are asked for by everyone on a trip. */
const moments = new Map<string, number>();
function moment(zone: string, day: string, time: string): number {
  const key = `${zone} ${day} ${time}`, have = moments.get(key);
  if (have !== undefined) return have;
  if (moments.size > 5000) moments.clear();
  const at = momentIn(zone, day, time).getTime();
  moments.set(key, at);
  return at;
}
const rad = Math.PI / 180;
const kilometers = (a: Spot, b: Spot) => 6371 * Math.hypot((b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), (b.lat - a.lat) * rad);
/** Longer than nearly any road takes, so a drive that couldn't matter isn't asked about. */
const atMost = (a: Spot, b: Spot) => 30 + kilometers(a, b) * 3.75;
/** Two names for one spot, such as a hotel in the airport. */
const together = (a: Spot, b: Spot) => kilometers(a, b) < 3;
const toFive = (n: number) => Math.max(5, Math.ceil(n / 5) * 5);
const quarter = (at: number, to: (n: number) => number) => to(at / (15 * MINUTE)) * 15 * MINUTE;

/** Something with a time that one person is doing. A drive says how long it takes and not where it goes, and a taxi when it comes and not how long it takes, so where they are after one isn't known. */
interface Event { i: Item; from: Maybe; to: Maybe; start: number | null; end: number | null; ends: { day: string; time: string } }
/** What's said differently for you, for one other person and for several. */
interface Said { all: boolean; you: boolean; one: string | null }

export function travelChecks(trip: Trip, look: Lookups): { leaves: Leave[]; warnings: Warning[]; unsure: Record<string, string>; /** Why it isn't known when whoever is looking has to leave home, or "". */ homeLost: string } {
  const { startsOn, endsOn, people } = trip;
  if (!startsOn || !endsOn) return { leaves: [], warnings: [], unsure: {}, homeLost: "" };
  let homeLost = "";
  const leaves = new Map<string, Leave>(), unsure: Record<string, string> = {};
  const found = new Map<string, { who: Person[]; say: (s: Said) => Omit<Warning, "key" | "who"> }>();
  const add = (key: (string | number | null)[], who: Person[], say: (s: Said) => Omit<Warning, "key" | "who">) => {
    const k = JSON.stringify(key), have = found.get(k);
    if (have) have.who.push(...who); else found.set(k, { who: [...who], say });
  };

  const bedOf = (s: Stay | undefined): Maybe => {
    if (!s) return null;
    if (s.lat == null || s.lng == null) return s.address ? look.place(s.address, null) : null;
    const zone = look.zone({ lat: s.lat, lng: s.lng });
    if (zone === undefined) return undefined;
    const there = zone ?? zoneOn(trip, s.checkIn ?? startsOn);
    return there ? { lat: s.lat, lng: s.lng, zone: there, name: s.address || `${s.lat},${s.lng}` } : null;
  };
  /** Where they are around then, for telling apart places with one name. The clock there doesn't matter. */
  const spotOf = (s: Stay | undefined): Near => (!s ? null : s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : s.address ? look.place(s.address, null) : null);
  const named = (words: string, near: Near): Maybe => (near ? look.place(words, near) : near);
  /** One end of something that travels. */
  const endOf = (i: Item, which: "from" | "to", near: Near): Maybe => {
    const words = which === "from" ? leavesFrom(i) : i.to;
    if (!words) return null;
    if (i.kind !== "flight") return named(words, near);
    return look.airport(words, near ?? null) ?? (near === undefined ? undefined : null);
  };
  const placeOf = (i: Item, near: Near): Maybe => {
    const pin = isMapLink(i.url) ? spotIn(i.url) : null;
    if (!pin) return i.place ? named(i.place, near) : null;
    const zone = look.zone(pin);
    return zone ? { ...pin, zone, name: `${pin.lat},${pin.lng}` } : zone === undefined ? undefined : null;
  };
  const what = (s: Stay) => [s.id, s.address, s.lat, s.lng];
  const times = (i: Item) => [i.id, i.day, i.at, i.until, endsAfter(i), i.from, i.to, i.place];

  // Most of them do the same things and sleep in the same places, so it's worked out once for everyone who does.
  const alike = new Map<string, { p: Person; on: Set<Item>; all: Person[] }>(), dated = new Map<string, Item[]>();
  for (const i of trip.items) if (i.day) dated.set(i.day, [...(dated.get(i.day) ?? []), i]);
  const nights = daysBetween(addDays(startsOn, -1), endsOn);
  for (const p of people) {
    const on = new Set(theirTravel(trip.items, p));
    for (const items of dated.values()) for (const i of yourDay(items, p, people).mine) if (!isTravel(i.kind)) on.add(i);
    const key = [...trip.items.filter((i) => on.has(i)).map((i) => i.id), ...nights.map((n) => stayOn(trip.stays, n, p)?.id ?? "")].join(), have = alike.get(key);
    if (have) have.all.push(p); else alike.set(key, { p, on, all: [p] });
  }
  for (const { p, on, all } of alike.values()) {
    const night = (day: string) => stayOn(trip.stays, day, p);
    const near = (day: string): Near => { const s = spotOf(night(day)); return s === null ? spotOf(night(addDays(day, -1))) : s; };
    // In the order of the plan. Something over several days isn't somewhere they are at one time.
    const events = inOrder(trip.items).filter((i) => on.has(i) && i.day && i.at && !i.lastDay && (i.status ?? "firm") === "firm").map((i): Event => {
      const ends = { day: addDays(i.day!, endsAfter(i)), time: i.until ?? i.at! }, go = isTravel(i.kind);
      const from = go ? endOf(i, "from", near(addDays(i.day!, -1))) : i.kind === "drive" || isTaxi(i.kind) ? null : placeOf(i, near(i.day!)), to = go ? endOf(i, "to", near(ends.day)) : from;
      const clock = (at: Maybe, day: string) => at?.zone ?? zoneOn(trip, day);
      const [a, b] = [clock(from, i.day!), clock(to, ends.day)];
      return { i, from, to, ends, start: a ? moment(a, i.day!, i.at!) : null, end: b ? moment(b, ends.day, ends.time) : null };
    });

    events.forEach((y, n) => {
      const day = y.i.day!, before = events.slice(0, n).filter((e) => e.ends.day === day), last = before.at(-1);
      if (last) connects(all, last, y) || tooFar(all, last, y, events);
      if (isTravel(y.i.kind)) leaveFor(all, y, before.filter((e) => e.i.kind !== "car").at(-1), night(addDays(day, -1)));
    });
    for (const day of daysBetween(startsOn, addDays(endsOn, -1))) if (day < endsOn) reaches(all, day, night(day), events);
  }

  /** The row that says when to leave, and a warning when that's in the middle of the night. */
  function leaveFor(who: Person[], y: Event, last: Event | undefined, bed: Stay | undefined) {
    // They've planned the drive there themselves.
    if (last && (last.i.kind === "drive" || isTaxi(last.i.kind))) return;
    const i = y.i, words = leavesFrom(i);
    let origin: Maybe = null, stay: Stay | undefined, from = "";
    if (last && isTravel(last.i.kind)) {
      // Changing planes. It's only a drive when it's another airport.
      if (!last.to || !y.from || together(last.to, y.from)) return;
      [origin, from] = [last.to, cityOf(last.i.to)];
    } else if (last?.from) [origin, from] = [last.from, last.i.title];
    else if (last?.from === undefined && last) return;
    else if (bed) [origin, stay, from] = [bedOf(bed), bed, bed.title];
    else return fromHome(who, y);
    const why = (reason: string) => { unsure[i.id] ??= `${reason} so we can't say when to leave.`; };
    if (!words) return why("The plan doesn't say where it leaves from,");
    if (y.from === null) { unsure[i.id] ??= i.kind === "flight" ? `We don't know which airport “${words}” is, so we can't say when to leave. Add its code, like this: Las Vegas (LAS).` : `We couldn't find “${words}”, so we can't say when to leave. Try its full name and the town.`; return; }
    if (origin === null) { unsure[i.id] ??= `We don't know where ${from} is, so we can't say when to leave. Add its address.`; return; }
    if (!origin || !y.from || y.start == null) return;
    const drive = look.drive(origin, y.from);
    if (drive === null) return why(`We couldn't find a way to drive from ${from} to ${words},`);
    if (drive === undefined) return;
    const minutes = toFive(drive), early = EARLY[i.kind]!, leave = nowIn(origin.zone, new Date(quarter(y.start - (minutes + early) * MINUTE, Math.floor)));
    const key = [i.id, from, leave.day, leave.time].join("|"), have = leaves.get(key);
    if (have) have.who.push(...who.map((p) => p.id));
    else leaves.set(key, { itemId: i.id, day: leave.day, at: leave.time, to: words, from, stayId: stay?.id ?? null, minutes, point: y.from.name, who: who.map((p) => p.id), zone: origin.zone });
    if (!stay || minutes <= FAR || (leave.day === i.day && leave.time >= BEFORE_DAWN)) return;
    const s = stay, [start, there, here] = [y.start, y.from.zone, origin.zone];
    add(["early", ...times(i), ...what(s)], who, ({ you, one }) => ({
      day: i.day, facts: [i.title, s.title], items: [i.id], stayId: s.id, personId: null, drive: true,
      title: `${you ? "You'd" : one ? `${one} would` : "They'd"} have to leave at ${timeText(leave.time)}${leave.day < i.day! ? " the night before" : ""}`,
      why: [
        `${you ? "Your" : "The"} ${i.kind} leaves ${cityOf(words)} at ${timeText(i.at!)}.`,
        `It's about ${longText(minutes)} of driving from ${s.title}.`,
        ...clocks(cityOf(words), there, s.title, here, start),
        i.kind === "flight" ? `This leaves ${you ? "you" : "them"} ${longText(early)} at the airport.` : `This gets ${you ? "you" : "them"} there ${longText(early)} before it leaves.`,
      ],
      brief: `It's about ${longText(minutes)} of driving from ${s.title}, where ${you ? "you" : "they"} are the night before.`,
    }));
  }

  /** Only for whoever is looking, who's the only one that's sent where they set out from. */
  function fromHome(who: Person[], y: Event) {
    const me = who.find((p) => p.id === trip.me), i = y.i;
    if (!trip.home || !me || !leavesFrom(i) || !leavesHome(trip, me, i) || !y.from || y.start == null) return;
    const origin = look.place(trip.home, y.from);
    if (origin === null) { homeLost = `We couldn't find “${trip.home}”. Try the full address, with the town.`; return; }
    const drive = origin && look.drive(origin, y.from);
    if (drive === null) { homeLost = `We couldn't find a way to drive from there to ${leavesFrom(i)}.`; return; }
    if (!origin || drive === undefined) return;
    const minutes = toFive(drive), leave = nowIn(origin.zone, new Date(quarter(y.start - (minutes + EARLY[i.kind]!) * MINUTE, Math.floor)));
    leaves.set(`home ${i.id}`, { itemId: i.id, day: leave.day, at: leave.time, to: leavesFrom(i), from: trip.home, stayId: null, minutes, point: y.from.name, who: [me.id], zone: origin.zone, home: true });
  }

  /** Getting to bed in the middle of the night, after a late landing or a long drive back. */
  function reaches(who: Person[], day: string, bed: Stay | undefined, events: Event[]) {
    const til = events.filter((e) => e.i.day! <= day && (e.ends.day === day || (e.ends.day === addDays(day, 1) && e.ends.time < SMALL_HOURS)));
    // Picking up a car is on the way, wherever it is, and takes as long as it says. A taxi from the airport doesn't make a late landing any earlier.
    const x = til.filter((e) => e.i.kind !== "car" && !isTaxi(e.i.kind)).at(-1), end = Math.max(...til.map((e) => e.end ?? 0));
    if (!bed || !x || x.i.kind === "drive" || !x.to || x.end == null) return;
    const to = bedOf(bed);
    if (!to) return;
    const go = isTravel(x.i.kind), out = x.i.kind === "flight" ? OUT : 0, late = moment(to.zone, addDays(day, 1), TOO_LATE);
    if (end + (out + atMost(x.to, to)) * MINUTE <= late) return;
    const drive = together(x.to, to) ? 0 : look.drive(x.to, to);
    if (drive == null) return;
    const minutes = toFive(drive), there = nowIn(to.zone, new Date(quarter(end + (out + minutes) * MINUTE, Math.round)));
    // A night out near where they sleep is what they wanted.
    if (end + (out + minutes) * MINUTE <= late || (!go && minutes <= FAR)) return;
    const [left, at] = [x.to.zone, x.end];
    add(["late", ...times(x.i), ...what(bed)], who, ({ you, one }) => ({
      day, facts: [x.i.title, bed.title], items: [x.i.id], stayId: bed.id, personId: null, drive: true,
      title: `${you ? "You'd" : one ? `${one} would` : "They'd"} get there at ${timeText(there.time)}`,
      why: [
        go ? `${you ? "Your" : "The"} ${x.i.kind} ${arrivesWord(x.i.kind).toLowerCase()}s in ${cityOf(x.i.to)} at ${timeText(x.ends.time)}.` : `“${x.i.title}” ${x.i.until ? "ends" : "starts"} at ${timeText(x.ends.time)}.`,
        `It's about ${longText(minutes)} of driving to ${bed.title}.`,
        ...clocks(go ? cityOf(x.i.to) : null, left, bed.title, to.zone, at),
        ...(out ? [`That's with ${longText(out)} to get out of the airport.`] : []),
      ],
      brief: `It's about ${longText(minutes)} of driving to ${bed.title}, where ${you ? "you" : "they"} sleep that night.`,
    }));
  }

  /** Two flights with too little time between them. True when that's what these are. */
  function connects(who: Person[], x: Event, y: Event): boolean {
    if (x.i.kind !== "flight" || y.i.kind !== "flight" || !x.i.until) return false;
    const two = !!x.to && !!y.from && !together(x.to, y.from), words = [x.i.to, leavesFrom(y.i)].map((w) => w.trim().toLowerCase());
    // Two airports nobody could find that aren't called the same could be on two clocks.
    if ((!x.to || !y.from) && words[0] && words[1] && words[0] !== words[1]) return false;
    const gap = (two ? y.start! - x.end! : moment("UTC", y.i.day!, y.i.at!) - moment("UTC", x.ends.day, x.ends.time)) / MINUTE;
    if (gap < 0 || gap >= CONNECTION) return false;
    add(["change", ...times(x.i), ...times(y.i)], who, ({ you, one }) => ({
      day: y.i.day, facts: [x.i.title, y.i.title], items: [x.i.id, y.i.id], stayId: null, personId: null, drive: false,
      title: gap ? `${longText(gap)} to change planes` : "No time to change planes",
      why: [`${you ? "You land" : one ? `${one} lands` : "They land"}${x.i.to ? ` in ${cityOf(x.i.to)}` : ""} at ${timeText(x.i.until!)} and ${one && !you ? "leaves" : "leave"} at ${timeText(y.i.at!)}.`, ...(two ? ["Those are two different airports."] : [])],
      brief: `“${x.i.title}” lands at ${timeText(x.i.until!)}, and “${y.i.title}” leaves at ${timeText(y.i.at!)}.`,
    }));
    return true;
  }

  function tooFar(who: Person[], x: Event, y: Event, events: Event[]) {
    const [a, b] = [x.to, y.from];
    if (!a || !b || x.end == null || y.start == null || together(a, b)) return;
    // Something at the same time as something else is a choice they haven't made yet, or already on the list.
    if ([x, y].some((e) => events.some((o) => o !== e && sameTime(o.i, e.i)))) return;
    const gap = (y.start - x.end) / MINUTE, spare = y.i.kind === "flight" ? 60 : 0;
    if (atMost(a, b) + spare <= gap) return;
    const drive = look.drive(a, b);
    if (drive == null) return;
    const minutes = toFive(drive);
    if (minutes < 15 || minutes + spare <= gap) return;
    const at = y.start;
    add(["far", ...times(x.i), ...times(y.i)], who, () => ({
      day: y.i.day, facts: [x.i.title, y.i.title], items: [x.i.id, y.i.id], stayId: null, personId: null, drive: true,
      title: "Not enough time to get there",
      why: [
        `“${x.i.title}” ${isTravel(x.i.kind) ? `${arrivesWord(x.i.kind).toLowerCase()}s` : x.i.until ? "ends" : "starts"} at ${timeText(x.ends.time)}.`,
        `“${y.i.title}” ${isTravel(y.i.kind) ? "leaves" : "starts"} at ${timeText(y.i.at!)}.`,
        `It's about ${longText(minutes)} of driving between them.`,
        ...clocks(null, a.zone, isTravel(y.i.kind) ? cityOf(leavesFrom(y.i)) : `“${y.i.title}”`, b.zone, at),
        ...(spare ? ["You have to be at the airport at least an hour before it leaves."] : []),
      ],
      brief: `It's about ${longText(minutes)} of driving between “${x.i.title}” and “${y.i.title}”.`,
    }));
  }

  // A room for a night when everyone it's for is still on the way there.
  for (const s of trip.stays) {
    if (!s.booked || !s.checkIn || !s.checkOut || s.checkIn >= s.checkOut) continue;
    const first = s.checkIn, here = sleepers(s, people).filter((p) => sleepsOn(p, first));
    if (!here.length || !here.every((p) => nightAboard(trip.items, p, first))) continue;
    for (const p of here) {
      const ride = theirTravel(trip.items, p).find((i) => i.day! <= first && nightAboard([i], { ...p, arrives: null, leaves: null }, first));
      if (ride) add(["aboard", s.id, first, ...times(ride)], [p], ({ you, one }) => ({
        day: first, facts: [s.title, ride.title], items: [ride.id], stayId: s.id, personId: null, drive: false,
        title: `Booked for a night ${you ? "you're" : one ? `${one} is` : "they're"} on the ${PLANE[ride.kind]}`,
        why: [`${s.title} is booked from ${weekdayText(first)}.`, `${you ? "Your" : "The"} ${ride.kind} ${arrivesWord(ride.kind).toLowerCase()}s ${weekdayText(addDays(ride.day!, endsAfter(ride)))}${ride.until ? ` at ${timeText(ride.until)}` : ""}.`],
        brief: `${s.title} is booked for the night of ${dayText(first)}.`,
      }));
    }
  }

  const picked = trip.dates.choices.find((c) => c.from === startsOn && c.to === endsOn);
  const pays = (id: string) => trip.costs.some((c) => !c.payback && c.split.includes(id)) || trip.planned.some((c) => (c.split.length ? c.split.includes(id) : payers(people).some((p) => p.id === id)))
    || trip.stays.some((s) => s.booked && !!share(s, people, id)?.cents);
  for (const p of people) {
    // Someone with their own first or last day has worked out how to come.
    if (!picked?.answers.some((a) => a.personId === p.id && a.answer === "no") || p.arrives || p.leaves || !pays(p.id)) continue;
    add(["cant", p.id, picked.id], [p], ({ you }) => ({
      day: null, facts: ["Still in the costs"], items: [], stayId: null, personId: p.id, drive: false,
      title: `${you ? "You said you" : `${p.name} said they`} can't come on these dates`,
      why: [`${you ? "You" : "They"} said no to ${rangeText(startsOn, endsOn)}, which are the trip's dates now.`, `${you ? "You're" : "They're"} still in what the trip costs.`, you ? "If you're coming after all, this is fine." : "If they aren't coming, take them off the trip."],
      brief: `${you ? "You're" : "They're"} still in what the trip costs.`,
    }));
  }

  const warnings = [...found].map(([key, { who, say }]): Warning => {
    const all = who.length === people.length;
    who.sort((a, b) => people.indexOf(a) - people.indexOf(b));
    const w = say({ all, you: all || who.some((p) => p.id === trip.me), one: who.length === 1 ? who[0]!.name : null });
    return { key, ...w, who: all || w.personId ? [] : who.map((p) => p.id) };
  });
  return { leaves: [...leaves.values()], warnings: warnings.sort((a, b) => (a.day ?? "").localeCompare(b.day ?? "")), unsure, homeLost };
}

/** Why the clock times don't add up, when two places aren't on the same one. `a` is null when it's something they do, which isn't the name of a place. */
function clocks(a: string | null, zoneA: string, b: string, zoneB: string, at: number): string[] {
  const read = (zone: string) => { const n = nowIn(zone, new Date(at)); return moment("UTC", n.day, n.time); };
  const n = (read(zoneA) - read(zoneB)) / MINUTE;
  const by = Math.abs(n) === 60 ? "an hour" : longText(Math.abs(n));
  return !n ? [] : a ? [`${a} is ${by} ${n < 0 ? "behind" : "ahead of"} ${b}.`] : [`Clocks are ${by} ${n < 0 ? "ahead" : "behind"} at ${b}.`];
}
