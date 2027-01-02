// The day before: what somebody needs for tomorrow, on Home above everything else (the owner's choice, 31 December 2026, over one card that opens a page of its
// own). It's there all day on the day before their trip, and from 5:00 PM before a day they travel, change places or go home (the owner's choice, the same day,
// over every evening of the trip). What isn't known is said, and a planner can send the group tomorrow's plan as a message.
import { addDays, timeText, weekdayText } from "./dates.ts";
import { endsAfter, isTaxi, isTravel, leavesFrom } from "./flights.ts";
import { BEFORE_DAWN, cityOf, directionsText, EVENING, goneBefore, leavesOn, longText, withoutHome } from "./leaving.ts";
import { names } from "./names.ts";
import { toBook } from "./remind.ts";
import { jobsOn } from "./jobs.ts";
import { takesPlace } from "./rideApps.ts";
import { bedOn, isSkipped, landingsOn, leavesHome, needsBooking, nowhereToSleep, theirTravel, thereOn, wokeIn, yourDay } from "./rules.ts";
import { beThereBy, nextTravel, rideCalled, rideTo, rideWith, stationOf, stationPlace, TAXI } from "./taxis.ts";
import { going, ownWay } from "./travel.ts";
import { type Item, type PackItem, type Person, type Stay, STATUS_NAMES, type TripView } from "./types.ts";

type Now = { day: string; time: string };
/** Why tomorrow matters: it's their first day, or they travel, change places or go home. */
export interface Ahead { day: string; why: "start" | "travel" | "move" | "home" }

/** Somebody who comes later on an overnight flight sets off before the day they get there. */
const firstDay = (trip: Pick<TripView, "startsOn" | "items">, p: Person) =>
  p.arrives ? theirTravel(trip.items, p).filter((i) => addDays(i.day!, endsAfter(i)) === p.arrives).reduce((first, i) => (i.day! < first ? i.day! : first), p.arrives) : trip.startsOn;
const lastDay = (trip: Pick<TripView, "endsOn">, p: Person) => p.leaves ?? trip.endsOn;
/** Where they wake up on a day, and where they go to bed. */
const beds = (trip: Pick<TripView, "stays" | "items">, p: Person, day: string) => ({ from: wokeIn(trip, p, day), to: bedOn(trip, p, day) });

/** Tomorrow, when somebody needs to get ready for it. Null on any other day. */
export function dayAhead(trip: Pick<TripView, "startsOn" | "endsOn" | "stays" | "items">, p: Person, now: Now): Ahead | null {
  const day = addDays(now.day, 1), first = firstDay(trip, p), last = lastDay(trip, p);
  if (!first || !last || day < first || day > last) return null;
  if (day === first) return { day, why: "start" };
  const travel = theirTravel(trip.items, p);
  // Whatever leaves tonight comes first.
  if (now.time < EVENING || travel.some((i) => i.day === now.day && !!i.at && i.at > now.time)) return null;
  if (day === last) return { day, why: "home" };
  if (travel.some((i) => i.day === day)) return { day, why: "travel" };
  const { from, to } = beds(trip, p, day);
  return from !== to ? { day, why: "move" } : null;
}

export interface AheadCard {
  title: string;
  lines: string[];
  /** The place they check out of, whose own note is said here in full and not again on the day. */
  leaving?: Stay;
  /** Directions, and where to. */
  go?: { label: string; place: string };
  /** There's a driving time in it, so its credit has to show. */
  driving?: boolean;
  /** What they're traveling on, when a ride there can be planned. */
  to?: Item;
  /** Their ride there. */
  ride?: Item;
}
const placeOf = (s: Stay): string => s.address || (s.lat != null ? `${s.lat},${s.lng}` : "");
const toStay = (s: Stay | undefined): AheadCard["go"] => (s && placeOf(s) ? { label: `Directions to ${s.title}`, place: placeOf(s) } : undefined);
const cap = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** "You're driving." */
const byWay = (how: string): string => ({ "Another way": "", "By train": "You're going by train.", "By bus": "You're going by bus.", "By ferry": "You're going by ferry." } as Record<string, string>)[how] ?? `You're ${how.charAt(0).toLowerCase()}${how.slice(1)}.`;
/** `when` is the day the card is about, which can be tonight. */
const leavesText = (i: Item, when: string): string => `Your ${i.kind} leaves ${i.from ? `${cityOf(i.from)} ` : ""}at ${timeText(i.at!)}${i.day === when ? "" : " tomorrow"}.`;
/** "Tonight" for what's still today, which is how a flight at 1 AM gets missed. */
const by = (when: { day: string; time: string }, ahead: Ahead): string => `${when.day < ahead.day ? "tonight " : ""}by ${timeText(when.time)}`;

/** The first thing to know about tomorrow. Null when there's nothing to say but the plan itself. */
export function aheadCard(trip: TripView, p: Person, ahead: Ahead): AheadCard | null {
  const { day } = ahead, { from, to } = beds(trip, p, day), first = nextTravel(trip.items, p, day, null);
  if (first) return travelCard(trip, p, ahead, first);
  const lands = landingsOn(theirTravel(trip.items, p), p, { day }).find((i) => i.until);
  if (lands) return { title: `You ${lands.kind === "flight" ? "land" : "arrive"}${lands.to ? ` in ${cityOf(lands.to)}` : ""} at ${timeText(lands.until!)}`, lines: [], go: toStay(to) };
  const there = ownWay(trip, p, "there", day), home = ownWay(trip, p, "home", day);
  if (there) return { title: there.at ? `You get there at ${timeText(there.at)}` : "You get there tomorrow", lines: [byWay(there.how)].filter(Boolean), go: toStay(to) };
  const homeward = home ? [byWay(home.how)].filter(Boolean) : [];
  if (from && from !== to) {
    // Whoever leaves before then isn't told the later time.
    if (home?.at && from.checkOutBy && home.at < from.checkOutBy) return { title: `You leave for home at ${timeText(home.at)}`, lines: homeward, leaving: from };
    return { title: from.checkOutBy ? `Check out by ${timeText(from.checkOutBy)}` : `Check out of ${from.title} tomorrow`, lines: home ? [...(home.at ? [`You leave for home at ${timeText(home.at)}.`] : []), ...homeward] : [], leaving: from };
  }
  if (home) return { title: home.at ? `You leave for home at ${timeText(home.at)}` : "You leave for home tomorrow", lines: homeward };
  if (ahead.why === "start") return { title: p.arrives && p.arrives !== trip.startsOn ? "You get there tomorrow" : `${trip.title} starts tomorrow`, lines: [], go: toStay(to) };
  return null;
}
function travelCard(trip: TripView, p: Person, ahead: Ahead, i: Item): AheadCard {
  const be = beThereBy(i), where = stationOf(i), place = stationPlace(i);
  if (!be) return { title: `${i.title} tomorrow`, lines: [`We don't know when to be at ${where}, because nobody has added the ${i.kind}'s time.`] };
  // A ride the evening before the trip has no day to be on.
  const can = !!trip.startsOn && be.day >= trip.startsOn ? { to: i } : {};
  const there = `Be at ${where} ${by(be, ahead)}`, ride = rideTo(trip.items, p.id, i), l = [be.day, ahead.day].flatMap((d) => leavesOn(trip.leaves, p.id, d)).find((x) => x.itemId === i.id);
  if (ride) return rideCard(trip, ride, ahead, { by: be, there: `${there}.`, leaves: leavesText(i, ride.day!) });
  if (l) return { title: `Leave ${l.day < ahead.day || l.at < BEFORE_DAWN ? "tonight at" : "by"} ${timeText(l.at)}`, lines: [leavesText(i, l.day), `It's about ${longText(l.minutes)} of driving.`], go: { label: directionsText(i.kind), place: l.point }, driving: true, ...can };
  return { title: there, lines: [leavesText(i, be.day)], ...(place ? { go: { label: directionsText(i.kind), place } } : {}), ...can };
}
function rideCard(trip: TripView, ride: Item, ahead: Ahead, to: { by: { day: string; time: string }; there: string; leaves: string }): AheadCard {
  const it = rideCalled(ride.airline), late = !!ride.at && `${ride.day} ${ride.at}` > `${to.by.day} ${to.by.time}`, tonight = ride.day! < ahead.day ? " tonight" : "";
  // Nobody books a taxi off the street, so there's nothing to say is booked.
  if (!needsBooking(ride) && !ride.at && ride.airline === TAXI) return { title: to.there.slice(0, -1), lines: ["You're going by taxi.", to.leaves], ride };
  const after = late ? ["It comes after that, so you'd be late."] : [];
  if (!needsBooking(ride)) return { title: ride.at ? `${cap(it)} comes${tonight} at ${timeText(ride.at)}` : `${cap(it)} is booked`, lines: [to.there, ...after, to.leaves], ride };
  const tip = bookTip(ride, trip.taxis);
  return { title: `Book ${it}${ride.at ? ` for ${timeText(ride.at)}${tonight}` : ""}`, lines: [...(tip ? [tip] : []), ...(!ride.at || late || !tip ? [to.there] : []), ...after], ride };
}
/** What happens when a ride's app opens. What can be filled in from here is only ever where they're going. */
export function bookTip(ride: Item, taxis: TripView["taxis"]): string {
  const { app, local } = rideWith(ride, taxis);
  if (local) return local.note || (local.phone ? `Call ${local.phone}.` : "");
  if (!app) return "";
  return takesPlace(app) && ride.drop ? `It opens with ${ride.to} filled in. Pick the time there.` : "Put in where you're going, and pick the time there.";
}

/** Whether to ask where they're leaving from, or that it couldn't be found: only once it says when to leave (the owner's pick, 1 January 2027, over a row under
 *  Travel from the start). With a ride or a drive there already planned, it wouldn't change anything. */
export function askHome(trip: TripView, p: Person, ahead: Ahead): "add" | "lost" | null {
  const i = nextTravel(trip.items, p, ahead.day, null);
  if (trip.home === undefined || !i?.at || !leavesFrom(i) || !leavesHome(trip, p, i) || rideTo(trip.items, p.id, i) || (trip.leaves ?? []).some((l) => l.itemId === i.id && l.who.includes(p.id))) return null;
  if (yourDay(trip.items.filter((x) => x.day === i.day), p, trip.people).mine.some((x) => x.kind === "drive" && !!x.at && x.at < i.at!)) return null;
  return !trip.home ? "add" : trip.homeLost ? "lost" : null;
}

/** What they still have to pack for the day before the trip: their own list, theirs of what everyone brings, and what they're bringing for the group. */
export const toPack = (trip: Pick<TripView, "packing">, me: string): PackItem[] => trip.packing.filter((x) => !x.packed && !x.buy && (x.mine || x.everyone || x.broughtBy === me));

/** What's on tomorrow and isn't booked: all of it for a planner, and their own rides for anyone else. The one the card is about isn't said again. */
export const bookFor = (trip: TripView, p: Person, ahead: Ahead, card: AheadCard | null): Item[] =>
  toBook(trip.items, ahead.day).filter((i) => i.day === ahead.day && i !== card?.ride && (p.planner || (isTaxi(i.kind) && i.in.includes(p.id))));

export interface Unknown { title: string; /** Where it's added, after the trip's address. */ href: string; /** Something they'd say for themselves, so it isn't only a planner's to add. */ own?: boolean }
/** What nobody has said about tomorrow, and they'd need to know. */
export function notKnown(trip: TripView, p: Person, ahead: Ahead): Unknown[] {
  const { day, why } = ahead, { from, to } = beds(trip, p, day), out: Unknown[] = [];
  const travel = theirTravel(trip.items, p).filter((i) => i.day === day), untimed = travel.filter((i) => !i.at);
  for (const i of untimed) out.push({ title: untimed.length === 1 ? `What time the ${i.kind} leaves` : `What time ${i.title} leaves`, href: `item/${i.id}` });
  const way = why === "start" ? "there" : why === "home" ? "home" : null;
  if (way && !travel.length && !going(trip, p, way)) out.push({ title: way === "there" ? "How you're getting there" : "How you're getting home", href: "travel", own: true });
  if (from && from !== to && !from.checkOutBy) out.push({ title: "When you have to check out", href: `edit/${from.id}` });
  if (to && from !== to) {
    if (!placeOf(to)) out.push({ title: `${to.title}'s address`, href: `edit/${to.id}` });
    if (!to.checkInFrom) out.push({ title: "When you can check in", href: `edit/${to.id}` });
  }
  if (trip.stays.length && day < trip.endsOn! && nowhereToSleep(trip, p, day)) out.push({ title: "Where you sleep tomorrow night", href: "houses" });
  return out;
}

/** What's still to come of today, for under tomorrow. Something with no time counts, because it could still be. */
export const leftToday = (mine: Item[], now: Now): boolean => mine.some((i) => i.day === now.day && !isSkipped(i) && (!i.at || (i.until && !i.lastDay && i.until > i.at ? i.until : i.at) >= now.time || endsAfter(i) > 0));

/** One person's part of tomorrow's message, to come after their name, or "" when there's nothing that's only theirs. */
function theirPart(trip: TripView, p: Person, ahead: Ahead): string {
  const { day } = ahead, i = nextTravel(trip.items, p, day, null);
  if (i) {
    const be = beThereBy(i), l = [addDays(day, -1), day].flatMap((d) => leavesOn(trip.leaves, p.id, d)).find((x) => x.itemId === i.id), ride = rideTo(trip.items, p.id, i);
    if (!be) return `${i.title}. We don't know what time it leaves yet.`;
    // "Kyoto Station" says by itself what it is.
    const named = i.kind !== "flight" && /\b(station|terminal|port)\b/i.test(i.from), where = named ? i.from : stationOf(i), city = !named && i.from && where !== "the boat" ? ` in ${cityOf(i.from)}` : "";
    return [
      l && !ride ? `leave ${l.day < day || l.at < BEFORE_DAWN ? "tonight at" : "by"} ${timeText(l.at)}.` : `be at ${where}${city} ${by(be, ahead)}.`,
      ride?.at ? `${cap(rideCalled(ride.airline))} comes at ${timeText(ride.at)}.` : "",
      `Your ${i.kind} leaves at ${timeText(i.at!)}.`,
    ].filter(Boolean).join(" ");
  }
  const lands = landingsOn(theirTravel(trip.items, p), p, { day }).find((i) => i.until);
  if (lands) return `${lands.kind === "flight" ? "landing" : "arriving"}${lands.to ? ` in ${cityOf(lands.to)}` : ""} at ${timeText(lands.until!)}.`;
  const there = ownWay(trip, p, "there", day), home = ownWay(trip, p, "home", day);
  const how = (w: { how: string }) => (w.how === "Another way" ? "" : w.how.charAt(0).toLowerCase() + w.how.slice(1));
  if (there) return `${[how(there), there.at && `there by ${timeText(there.at)}`].filter(Boolean).join(", and ") || "getting there tomorrow"}.`;
  if (home) return `leaving for home${home.at ? ` at ${timeText(home.at)}` : ""}${how(home) ? `, ${how(home)}` : ""}.`;
  // It goes from the planner's own phone, so it's them asking.
  return day === firstDay(trip, p) && !going(trip, p, "there") ? "how are you getting there?" : "";
}
/** Puts people with the same words together, in the trip's order. */
function together(said: [Person, string][]): [Person[], string][] {
  const out: [Person[], string][] = [];
  for (const [p, words] of said) { const same = out.find(([, w]) => w === words); if (same) same[0].push(p); else out.push([[p], words]); }
  return out;
}

/**
 * Tomorrow as a message for the whole group, for a planner to change and send (the owner's choice, 31 December 2026). It can be forwarded to anyone, so door
 * codes, confirmation numbers and what a place says about leaving are never in it, or a place that only planners can see.
 */
export function groupMessage(view: TripView, ahead: Ahead): string {
  const trip = withoutHome(view);
  const { day } = ahead, people = trip.people.filter((p) => thereOn(p, day) || theirTravel(trip.items, p).some((i) => i.day === day));
  const all = (some: Person[]) => some.length === people.length, who = (some: Person[]) => names(some.map((p) => p.name));
  const own = together(people.map((p) => [p, theirPart(trip, p, ahead)] as [Person, string]).filter(([, words]) => words)).map(([some, words]) => (all(some) && people.length > 1 ? `Everyone: ${words}` : `${who(some)}: ${words}`));
    const stays = trip.stays.filter((s) => s.shown && s.booked), bed = new Map(people.map((p) => [p, beds(trip, p, day)]));
  // Whoever has to leave before then isn't told the later time.
  const goneBy = (p: Person, s: Stay) => leavesOn(trip.leaves, p.id, addDays(day, -1)).some((l) => l.stayId === s.id && l.day < day) || !!goneBefore(leavesOn(trip.leaves, p.id, day).filter((l) => l.stayId === s.id), s.checkOutBy);
  const out = stays.flatMap((s) => { const some = people.filter((p) => { const { from, to } = bed.get(p)!; return from?.id === s.id && to !== s && !!from.checkOutBy && !goneBy(p, s); }); return some.length ? [`${all(some) ? "Check" : `${who(some)}: check`} out of ${s.title} by ${timeText(s.checkOutBy)}.`] : []; });
  const into = stays.flatMap((s) => {
    const some = people.filter((p) => bed.get(p)!.to === s);
    if (!some.some((p) => bed.get(p)!.from !== s)) return [];
    return [`${all(some) ? "We're" : `${who(some)} ${some.length === 1 ? "is" : "are"}`} staying at ${[s.title, s.address].filter(Boolean).join(", ")}.${s.checkInFrom ? ` Check in is from ${timeText(s.checkInFrom)}.` : ""}`];
  });
  const plan = trip.items.filter((i) => i.day === day && !isSkipped(i) && !isTravel(i.kind) && !isTaxi(i.kind)).map((i) => {
    const some = people.filter((p) => i.in.includes(p.id));
    return `${i.at ? `${timeText(i.at)}: ` : ""}${i.title}${some.length && !all(some) ? `, for ${who(some)}` : ""}${i.status === "firm" ? "" : ` (${STATUS_NAMES[i.status].toLowerCase()})`}`;
  });
  const jobs = people.flatMap((p) => jobsOn(trip, p.id, day).filter((j) => !j.done).map((j) => `${p.name}: ${j.title}${j.at ? ` at ${timeText(j.at)}` : ""}.`));
  return [[`Tomorrow is ${weekdayText(day)}.`], own, [...out, ...into], plan, jobs.length ? ["Who's doing what:", ...jobs] : [], ["The rest is in the app."]].filter((x) => x.length).map((x) => x.join("\n")).join("\n\n");
}
