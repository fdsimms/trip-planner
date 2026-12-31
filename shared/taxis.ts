// Taxis and rideshares on the plan: a ride with its people in it, which app or company it is, and what's said about it on the day. Booking one happens in its own
// app, which can't tell us about it or be told a time, so somebody says here once it's booked. Which apps there are is `shared/rideApps.ts`.
import { addDays, timeText, zoneOn } from "./dates.ts";
import { EARLY, endsAfter, isTaxi, isTravel } from "./flights.ts";
import { cityOf } from "./leaving.ts";
import { appNamed, appsIn, countryOf, type AppsThere, type RideApp } from "./rideApps.ts";
import { isSkipped, stayOn, theirTravel } from "./rules.ts";
import type { Item, LocalTaxi, Person, TripView } from "./types.ts";
import type { Lookups } from "./warnings.ts";

/** What a taxi is called when it isn't any company in particular. */
export const TAXI = "Taxi";
export const rideTitle = (by: string, to: string): string => `${by} to ${to}`;
/** Which one it is, inside a sentence: "your Uber", "your taxi". One the group added goes by its own name: "Cove Taxi", "the hotel's driver". */
export const rideCalled = (by: string, a: "your" | "the" = "your"): string => (by === TAXI ? `${a} taxi` : appNamed(by) ? `${a} ${by}` : by.replace(/^The\b/, "the"));
/** Anyone can plan a ride, and it's changed by whoever is in it, whoever added it and planners. */
export const mayChangeRide = (i: Pick<Item, "in" | "addedBy">, me: string, planner: boolean): boolean => planner || i.addedBy === me || i.in.includes(me);
/** Taking off a taxi or an app the group added. */
export const mayChangeTaxi = (t: Pick<LocalTaxi, "addedBy">, me: string, planner: boolean): boolean => planner || t.addedBy === me;

/** What a ride is with: one of the apps, or one the group added. Neither for a taxi off the street. */
export function rideWith(i: Pick<Item, "airline">, taxis: LocalTaxi[] | undefined): { app?: RideApp; local?: LocalTaxi } {
  const name = i.airline.trim().toLowerCase(), local = taxis?.find((t) => t.name.toLowerCase() === name);
  // What somebody added says more than the list does, such as which number to call.
  return local ? { local } : { app: appNamed(i.airline) };
}

const back = (day: string, time: string, by: number): { day: string; time: string } => {
  const at = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) - by, n = ((at % 1440) + 1440) % 1440;
  return { day: at < 0 ? addDays(day, -1) : day, time: `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}` };
};
/** When to be there for something that leaves, on the clock where it leaves. Null for anything else, and while its time isn't known. */
export const beThereBy = (i: Pick<Item, "kind" | "day" | "at">): { day: string; time: string } | null => (isTravel(i.kind) && i.day && i.at ? back(i.day, i.at, EARLY[i.kind] ?? 0) : null);
/** Where it leaves from, for a ride there: "the airport". */
export const stationOf = (i: Pick<Item, "kind">): string => ({ flight: "the airport", train: "the station", bus: "the bus station" } as Record<string, string>)[i.kind] ?? "the boat";

/** What a map is asked for to get to where something leaves: "Toronto (YYZ) airport". Empty when nobody has said where that is. */
export function stationPlace(i: Pick<Item, "kind" | "from" | "place">): string {
  if (i.place || !i.from) return i.place;
  const word = ({ flight: "airport", train: "station", bus: "bus station" } as Record<string, string>)[i.kind];
  return !word || new RegExp(`\\b${word}\\b|terminal`, "i").test(i.from) ? i.from : `${i.from} ${word}`;
}

/** How long before something leaves a taxi can come and still be the one that gets them to it. */
export const TO_IT = 5 * 60;
/** Someone's ride to what they're traveling on: one that says it goes there, or else the last to come before it. */
export function rideTo(items: Item[], personId: string, to: Item): Item | undefined {
  const by = beThereBy(to), days = [to.day, by?.day], on = (i: Item) => `${i.day} ${i.at}`;
  const theirs = items.filter((i) => isTaxi(i.kind) && !isSkipped(i) && i.in.includes(personId) && days.includes(i.day));
  const says = theirs.filter((i) => i.to === stationOf(to) && (!i.at || !to.at || on(i) < on(to)));
  if (says.length || !to.at) return says.at(-1);
  const from = back(to.day!, to.at, TO_IT), early = `${from.day} ${from.time}`;
  return theirs.filter((i) => i.at && on(i) >= early && on(i) < on(to)).sort((a, b) => on(a).localeCompare(on(b))).at(-1);
}

type Trip = Pick<TripView, "items" | "people" | "stays" | "timeZone" | "timeChanges" | "zones">;
/** The first thing that person travels on after a time that day, or the first of the day when there's no time yet. */
export const nextTravel = (items: Item[], person: Person, day: string, at: string | null): Item | undefined =>
  theirTravel(items, person).filter((i) => i.day === day && (!at || !i.at || i.at > at)).sort((a, b) => (a.at ?? "99").localeCompare(b.at ?? "99"))[0];
/** What that person has just come off: the last to arrive that day, by that time. */
export const lastLanding = (items: Item[], person: Person, day: string, at: string | null): Item | undefined =>
  !at ? undefined : theirTravel(items, person).filter((i) => i.until && addDays(i.day!, endsAfter(i)) === day && i.until <= at).sort((a, b) => a.until!.localeCompare(b.until!)).at(-1);

/** The country a ride is in, by its time zone, or null when that isn't known. A ride to a flight is where the flight leaves, which can be home. */
export function rideZone(trip: Trip, person: Person, day: string, at: string | null, to?: Item): string | null {
  const zones = trip.zones ?? {}, next = to ?? nextTravel(trip.items, person, day, at), last = to ? undefined : lastLanding(trip.items, person, day, at);
  if (last) return zones[`${last.id}:to`] ?? (last.kind === "flight" ? null : zoneOn(trip, day) || null);
  if (next) return zones[`${next.id}:from`] ?? (next.kind === "flight" ? null : zoneOn(trip, day) || null);
  const stay = stayOn(trip.stays, day, person) ?? stayOn(trip.stays, addDays(day, -1), person);
  return (stay && zones[stay.id]) || zoneOn(trip, day) || null;
}
/** The names to pick from for a ride there: the country's apps and what the group added, and always a taxi. */
export function ridesToPick(zone: string | null, taxis: LocalTaxi[] | undefined): { names: string[]; there: AppsThere | null } {
  const there = appsIn(countryOf(zone)), local = (taxis ?? []).map((t) => t.name);
  // Not knowing where it is isn't knowing that Uber isn't there.
  const apps = there ? there.apps.map((a) => a.name) : zone ? [] : ["Uber"];
  return { names: [...new Set([...apps, ...local, TAXI])], there };
}

/** Where the trip is, for the page of taxis and rideshares: each country once, and each place we have no list for by its own name. */
export function countriesOn(trip: Pick<TripView, "stays" | "timeZone" | "timeChanges" | "zones">): { key: string; there: AppsThere | null; near: string | null }[] {
  const out = new Map<string, { key: string; there: AppsThere | null; near: string | null }>();
  const add = (zone: string | undefined, near: string | null) => {
    const code = countryOf(zone), there = appsIn(code), key = code ?? near ?? "";
    // Without a place, a zone we have no list for adds nothing once something else is known.
    if (!out.has(key) && (there || near || !out.size)) out.set(key, { key, there, near: there ? null : near });
  };
  for (const s of trip.stays.filter((x) => x.booked && x.shown)) { const zone = trip.zones?.[s.id]; if (zone) add(zone, s.town || s.title); }
  for (const zone of [trip.timeZone, ...trip.timeChanges.map((c) => c.zone)]) if (zone) add(zone, null);
  return out.size ? [...out.values()] : [{ key: "", there: null, near: null }];
}

/** The time zones that say which country things are in. Only what's booked is looked up, which the driving times ask for anyway. */
export function placeZones(trip: Pick<TripView, "stays" | "items">, look: Pick<Lookups, "zone" | "place" | "airport">): Record<string, string> {
  const out: Record<string, string> = {}, put = (key: string, zone: string | null | undefined) => { if (zone) out[key] = zone; };
  const booked = trip.stays.filter((s) => s.booked);
  for (const s of booked) put(s.id, s.lat != null && s.lng != null ? look.zone({ lat: s.lat, lng: s.lng }) : s.address ? look.place(s.address, null)?.zone : null);
  for (const i of trip.items) {
    if (i.kind !== "flight" || !i.day || isSkipped(i)) continue;
    const near = spotNear(booked, i.day);
    put(`${i.id}:from`, i.from ? look.airport(i.from, near)?.zone : null);
    put(`${i.id}:to`, i.to ? look.airport(i.to, near)?.zone : null);
  }
  return out;
}
/** A booked place with a spot of its own around that day, for telling apart two airports with one name. */
function spotNear(stays: TripView["stays"], day: string): { lat: number; lng: number } | null {
  const s = [...stays].filter((x) => x.lat != null && x.lng != null).sort((a, b) => Number((b.checkIn ?? "") <= day) - Number((a.checkIn ?? "") <= day))[0];
  return s ? { lat: s.lat!, lng: s.lng! } : null;
}
/**
 * Exactly where a ride goes, for an app that can be told. It's the spot somebody picked, the place they're staying, or the airport. A place that was only looked
 * up isn't good enough: those are kept to about a kilometer (server/src/drives.ts), and a listing's rough area can be further off than that.
 */
export function dropOf(i: Pick<Item, "to" | "place" | "day">, own: { lat: number; lng: number } | null, trip: Pick<TripView, "stays">, airport: Lookups["airport"]): Item["drop"] {
  const name = i.place || i.to;
  if (own) return { ...own, name };
  const stay = trip.stays.find((s) => s.spot === "exact" && s.lat != null && s.lng != null && ((!!i.place && s.address === i.place) || (!i.place && s.title === i.to)));
  if (stay) return { lat: stay.lat!, lng: stay.lng!, name: stay.address || stay.title };
  const found = i.place && (/airport|terminal/i.test(`${i.to} ${i.place}`) || /\([A-Z]{3}\)/.test(i.place)) ? airport(i.place, spotNear(trip.stays.filter((s) => s.booked), i.day ?? "")) : null;
  return found ? { lat: found.lat, lng: found.lng, name: found.name } : undefined;
}

/** Where a ride can go that day without anyone typing it: what they're traveling on, and where they sleep. */
export function ridePlaces(trip: Pick<TripView, "items" | "stays">, person: Person, day: string): { to: string; place: string; item?: Item }[] {
  const next = nextTravel(trip.items, person, day, null), bed = stayOn(trip.stays, day, person), had = stayOn(trip.stays, addDays(day, -1), person);
  return [...(next ? [{ to: stationOf(next), place: stationPlace(next), item: next }] : []), ...[...new Set([bed, had])].filter((s) => !!s).map((s) => ({ to: s.title, place: s.address }))];
}
/** Someone's ride from where they come in to where they sleep that night, and where that is. */
export function rideOn(trip: Pick<TripView, "items" | "stays">, person: Person, from: Item): { day: string; to: string; place: string; ride?: Item } | null {
  const over = endsAfter(from), day = from.day && addDays(from.day, over), stay = day ? stayOn(trip.stays, day, person) : undefined;
  // After a night on the way they haven't been there yet, even when the room was booked for that night too.
  if (!day || !stay || (!over && stay === stayOn(trip.stays, addDays(day, -1), person))) return null;
  return { day, to: stay.title, place: stay.address, ride: trip.items.find((i) => isTaxi(i.kind) && !isSkipped(i) && i.day === day && i.to === stay.title && i.in.includes(person.id)) };
}

/** What to say about where they are before a ride, or what it's for: "You land in Halifax at 1:50 PM.", "Be at the airport by 8:40 AM." */
export function rideHint(trip: Pick<TripView, "items">, person: Person, day: string, at: string | null, to?: Item): string {
  const next = to ?? (at ? nextTravel(trip.items, person, day, at) : undefined), last = to ? undefined : lastLanding(trip.items, person, day, at);
  const by = next && beThereBy(next);
  // The nearer of the two is what the ride is about.
  if (last && !(next?.at && at && next.at > at && beforeBy(at, last.until!) > beforeBy(next.at, at))) return `You ${last.kind === "flight" ? "land" : "arrive"}${last.to ? ` in ${cityOf(last.to)}` : ""} at ${timeText(last.until!)}.`;
  return by ? `Be at ${stationOf(next!)} by ${timeText(by.time)}.` : "";
}
const beforeBy = (a: string, b: string) => Number(a.slice(0, 2)) * 60 + Number(a.slice(3)) - Number(b.slice(0, 2)) * 60 - Number(b.slice(3));
