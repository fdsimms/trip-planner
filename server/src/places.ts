import type { DB } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, day, text } from "./check.ts";
import { keep, kept } from "./lookups.ts";
import { type Me } from "./trips.ts";
import { staysOf } from "./stays.ts";
import { stopsOf } from "./stops.ts";
import { stopOn } from "../../shared/stops.ts";
import { mapNumber } from "../../shared/calling.ts";
import { canLookFor, type Found, type Spot } from "../../shared/places.ts";

// Suggesting places while someone types where something is. Geoapify answers (the owner's choice, 30 December 2026, over Google, which doesn't allow
// keeping names and addresses, and Apple, which doesn't either and wants its own map beside them). It's given what's typed in that field and a point to
// search near, never who typed it or which trip it's for, because this server asks and not the phone. Without a key nothing offers it.

/** Asks for places. `near` is where to look first. `towns` is for finding where a town is, and nothing smaller. */
export type FindPlaces = (q: { text: string; near: Spot | null; towns?: boolean }) => Promise<Found[]>;

/** Asks for a place's phone number, by the id it was found with. "" when the map doesn't have it. */
export type FindNumber = (id: string) => Promise<string>;

interface Answer { place_id?: unknown; name?: unknown; city?: unknown; town?: unknown; village?: unknown; country_code?: unknown; lat?: unknown; lon?: unknown; formatted?: unknown; address_line1?: unknown; address_line2?: unknown; result_type?: unknown }
const said = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isPlaceId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8,400}$/i.test(v);
/** Its answer, held to what the app needs. An address has no name of its own, so it's called by its first line. */
export function foundIn(answer: unknown): Found[] {
  const rows = (answer as { results?: unknown } | null)?.results;
  return (Array.isArray(rows) ? (rows as Answer[]) : []).flatMap((r): Found[] => {
    if (typeof r.lat !== "number" || typeof r.lon !== "number") return [];
    const whole = said(r.formatted), named = r.result_type === "amenity" || r.result_type === "unknown" ? said(r.name) : "";
    const first = named || said(r.address_line1) || whole.split(",")[0]!.trim(), rest = named || said(r.address_line1) ? said(r.address_line2) : whole.slice(first.length).replace(/^[,\s]+/, "");
    if (!first) return [];
    return [{ name: first.slice(0, 80), named: !!named, address: rest.slice(0, 200), whole: (whole || [first, rest].filter(Boolean).join(", ")).slice(0, 200), town: (said(r.city) || said(r.town) || said(r.village)).slice(0, 80), lat: r.lat, lng: r.lon, ...(named && isPlaceId(r.place_id) ? { id: r.place_id } : {}), ...(/^[a-z]{2}$/i.test(said(r.country_code)) ? { country: said(r.country_code).toUpperCase() } : {}) }];
  });
}
/** Where to look near is sent to within a kilometer, since it can be the house they're in. */
export const geoapify = (key: string): FindPlaces => async ({ text: q, near, towns }) => {
  const ask = new URLSearchParams({ text: q, format: "json", limit: "5", lang: "en", apiKey: key, ...(towns ? { type: "city" } : {}), ...(near ? { bias: `proximity:${near.lng.toFixed(2)},${near.lat.toFixed(2)}` } : {}) });
  const res = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${ask}`, { signal: AbortSignal.timeout(5000) });
  // The address has the key in it, so it's left out of what's written down.
  if (!res.ok) throw new Error(`Geoapify answered ${res.status}`);
  return foundIn(await res.json());
};
/** The number in its answer about one place. */
export function numberIn(answer: unknown): string {
  const all = (answer as { features?: { properties?: { contact?: { phone?: unknown } } }[] } | null)?.features;
  return (Array.isArray(all) ? all : []).map((f) => mapNumber(f?.properties?.contact?.phone)).find(Boolean) ?? "";
}
export const geoapifyNumber = (key: string): FindNumber => async (id) => {
  const res = await fetch(`https://api.geoapify.com/v2/place-details?${new URLSearchParams({ id, features: "details", apiKey: key })}`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Geoapify answered ${res.status}`);
  return numberIn(await res.json());
};

/** How far apart two spots are, near enough for picking which of two towns is meant. */
const apart = (a: Spot, b: Spot) => {
  const rad = Math.PI / 180, [x, y] = [a.lat * rad, b.lat * rad];
  return Math.acos(Math.min(1, Math.sin(x) * Math.sin(y) + Math.cos(x) * Math.cos(y) * Math.cos((a.lng - b.lng) * rad)));
};
/** Which town is meant by each name, from everywhere there's one called that: the ones that are closest to each other, since they're on one trip. Lagos beside
 *  Lisbon and Porto isn't the one in Nigeria. `known` are spots that are certain, such as a booked place. */
export function whichTowns(names: Spot[][], known: Spot[]): (Spot | null)[] {
  const far = (s: Spot, n: number) => known.reduce((sum, k) => sum + apart(s, k), 0) + names.reduce((sum, others, i) => sum + (i === n || !others.length ? 0 : Math.min(...others.map((o) => apart(s, o)))), 0);
  return names.map((all, n) => (all.length ? all.map((s) => ({ s, d: far(s, n) })).reduce((a, b) => (b.d < a.d ? b : a)).s : null));
}

const TOWNS_MS = 90 * 24 * 60 * 60_000;
/** Everywhere there's a town by this name. It's asked once, and not again for every letter somebody types. */
async function townsCalled(db: DB, find: FindPlaces, name: string, now: Date): Promise<Spot[]> {
  const key = name.trim().toLowerCase(), have = kept<Spot[]>(db, "town", key);
  if (have && now.getTime() - have.at < TOWNS_MS) return have.value;
  const found = (await find({ text: name, near: null, towns: true })).map(({ lat, lng }) => ({ lat, lng }));
  keep(db, "town", key, found, now);
  return found;
}

/** Where to look first: where they're sleeping that night, then the stop that day is in, then anywhere else the trip goes. */
async function nearOf(db: DB, find: FindPlaces, on: Me, when: string | null, now: Date): Promise<Spot | null> {
  const stays = staysOf(db, on.trip.id).map((s) => s.facts).filter((s) => s.shown || on.me.planner), stops = stopsOf(db, on.trip.id);
  const spots = stays.filter((s) => s.lat != null && s.lng != null).map((s) => ({ stay: s, spot: { lat: s.lat!, lng: s.lng! } }));
  const there = when ? spots.find(({ stay: s }) => s.booked && s.checkIn && s.checkOut && s.checkIn <= when && when < s.checkOut) : undefined;
  if (there) return there.spot;
  const stop = when ? stopOn(stops, when) : undefined;
  const towns = stops.length ? stops.map((s) => s.name) : [...new Set(stays.map((s) => s.town).filter(Boolean))].slice(0, 5);
  const places = whichTowns(await Promise.all(towns.map((t) => townsCalled(db, find, t, now))), spots.map((s) => s.spot));
  return (stop && places[stops.indexOf(stop)]) || spots[0]?.spot || places.find((p) => p) || null;
}

/** One search is a credit of Geoapify's, so the same letters aren't asked about twice in a while. */
const LATELY = 300;
export function placeFinder(db: DB, find: FindPlaces) {
  const lately = new Map<string, Found[]>();
  return async (on: Me, b: Body, now: Date): Promise<Found[]> => {
    const typed = text(b.text, "What you're looking for", 200);
    if (!canLookFor(typed)) return [];
    try {
      const near = await nearOf(db, find, on, day(b.day, "The day"), now);
      const key = JSON.stringify([typed.toLowerCase(), near]), have = lately.get(key);
      if (have) return have;
      const found = await find({ text: typed, near });
      lately.set(key, found);
      if (lately.size > LATELY) lately.delete(lately.keys().next().value!);
      return found;
    } catch (e) {
      if (e instanceof HttpError) throw e;
      console.error(e);
      throw new HttpError(502, "Couldn't look for places right now. You can still type the address.");
    }
  };
}

/** The number of a place somebody picked. It costs a credit too, so it's asked once. Not having one only means that it's typed, so nothing is said when it can't be asked. */
export function numberFinder(find: FindNumber) {
  const lately = new Map<string, string>();
  return async (b: Body): Promise<string> => {
    if (!isPlaceId(b.id)) return "";
    const have = lately.get(b.id);
    if (have !== undefined) return have;
    try {
      const phone = await find(b.id);
      lately.set(b.id, phone);
      if (lately.size > LATELY) lately.delete(lately.keys().next().value!);
      return phone;
    } catch (e) {
      console.error(e);
      return "";
    }
  };
}
