import { type DB, sha256 } from "./db.ts";
import { airportIn } from "./airports.ts";
import { keep, kept } from "./lookups.ts";
import { dayKey } from "../../shared/dates.ts";
import type { Spot } from "../../shared/places.ts";
import { placeZones } from "../../shared/taxis.ts";
import type { TripView } from "../../shared/types.ts";
import { type Lookups, type Place, travelChecks } from "../../shared/warnings.ts";

// Where things on the plan are and how long the drives between them take, for when to leave and what a planner should check (shared/warnings.ts). Geoapify
// answers, which lets what it says be kept, so each is asked once. It's given two spots to within a kilometer, or the words somebody typed for where
// something is, and never who's going or which trip it's for. Without a key nothing is looked up, and then nothing that needs it is said.

type Found = Omit<Place, "name">;
/** Asks a map service. Null is that there's no answer, and an error that it couldn't be asked. */
export interface Maps {
  find: (words: string, near: Spot | null) => Promise<Found | null>;
  zone: (at: Spot) => Promise<string | null>;
  drive: (from: Spot, to: Spot) => Promise<number | null>;
}

/** To within a kilometer, since it can be the house they're in. The drives this is for are long enough that it doesn't matter. */
const about = (s: Spot): Spot => ({ lat: Math.round(s.lat * 100) / 100, lng: Math.round(s.lng * 100) / 100 });
/** How sure it has to be that it found what was meant, from 0 to 1. */
const SURE = 0.7;
const isZone = (zone: unknown): zone is string => { try { new Intl.DateTimeFormat("en-US", { timeZone: zone as string }); return typeof zone === "string" && !!zone; } catch { return false; } };
interface Row { lat?: unknown; lon?: unknown; timezone?: { name?: unknown }; rank?: { confidence?: unknown } }
const first = (answer: unknown): Row | undefined => { const rows = (answer as { results?: unknown } | null)?.results; return Array.isArray(rows) ? (rows[0] as Row) : undefined; };
export function placeIn(answer: unknown): Found | null {
  const r = first(answer), zone = r?.timezone?.name;
  if (typeof r?.lat !== "number" || typeof r.lon !== "number" || !isZone(zone) || !(Number(r.rank?.confidence) >= SURE)) return null;
  return { lat: r.lat, lng: r.lon, zone };
}
/** Its seconds, as minutes. */
export function minutesIn(answer: unknown): number | null {
  const time = (first(answer) as { time?: unknown } | undefined)?.time;
  return typeof time === "number" && time >= 0 ? Math.round(time / 60) : null;
}
/** What it says when there's no road between two places, which is an answer and not a failure. */
const NO_WAY = /no path|no suitable edges|too long distance/i;

/** https://apidocs.geoapify.com/docs/geocoding and /docs/routing. A drive is one credit, and one more for each 500 km. */
export function geoapifyMaps(key: string): Maps {
  const ask = async (path: string, q: Record<string, string>): Promise<unknown> => {
    const res = await fetch(`https://api.geoapify.com/v1/${path}?${new URLSearchParams({ ...q, format: "json", apiKey: key })}`, { signal: AbortSignal.timeout(6000) });
    if (res.ok) return res.json();
    const said = res.status === 400 ? ((await res.json().catch(() => null)) as { message?: unknown } | null)?.message : "";
    if (typeof said === "string" && NO_WAY.test(said)) return null;
    // The address has the key in it, so it's left out of what's written down.
    throw new Error(`Geoapify answered ${res.status}`);
  };
  return {
    // As far as anyone drives in a day. One with the same name in another country isn't theirs.
    find: async (words, near) => placeIn(await ask("geocode/search", { text: words, limit: "1", lang: "en", ...(near ? { filter: `circle:${near.lng.toFixed(2)},${near.lat.toFixed(2)},400000`, bias: `proximity:${near.lng.toFixed(2)},${near.lat.toFixed(2)}` } : {}) })),
    zone: async (at) => { const name = first(await ask("geocode/reverse", { lat: String(at.lat), lon: String(at.lng), limit: "1" }))?.timezone?.name; return isZone(name) ? name : null; },
    drive: async (from, to) => minutesIn(await ask("routing", { waypoints: `${from.lat},${from.lng}|${to.lat},${to.lng}`, mode: "drive" })),
  };
}

/** Something that hasn't been looked up yet. */
interface Need { what: "place" | "zone" | "drive"; key: string; ask: (maps: Maps) => Promise<unknown> }
const WEEK = 7 * 24 * 60 * 60_000;
/** What's already known, with what isn't added to `missing`. What couldn't be found is asked about again after a week, and until then it still can't be. */
function known(db: DB, now: Date, missing: Map<string, Need>): Lookups {
  const read = new Map<string, unknown>();
  const get = <T>(what: Need["what"], key: string, ask: Need["ask"]): T | null | undefined => {
    const id = `${what} ${key}`;
    if (read.has(id)) return read.get(id) as T | null | undefined;
    const have = kept<T | null>(db, what, key);
    if (!have || (have.value === null && now.getTime() - have.at > WEEK)) missing.set(id, { what, key, ask });
    read.set(id, have?.value);
    return have?.value;
  };
  const spot = (s: Spot) => { const { lat, lng } = about(s); return `${lat},${lng}`; };
  return {
    airport: airportIn,
    // An address can be somebody's house, and this outlives the trip it was on. So neither the words nor the exact spot are kept.
    place: (words, near) => {
      const at = get<Found>("place", sha256(`${words.trim().toLowerCase()}|${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ""}`), async (m) => { const f = await m.find(words, near && about(near)); return f && { ...about(f), zone: f.zone }; });
      return at && { ...at, name: words.trim() };
    },
    zone: (at) => get<string>("zone", spot(at), (m) => m.zone(about(at))),
    drive: (from, to) => (spot(from) === spot(to) ? 0 : get<number>("drive", `${spot(from)} ${spot(to)}`, (m) => m.drive(about(from), about(to)))),
  };
}
type Trip = Parameters<typeof travelChecks>[0];
/** When to leave and what to check, going by what's been looked up so far. */
export function checksNow(db: DB, trip: Trip, now: Date): ReturnType<typeof travelChecks> & { zones: Record<string, string>; missing: Need[] } {
  const missing = new Map<string, Need>(), look = known(db, now, missing);
  return { ...travelChecks(trip, look), zones: placeZones(trip, look), missing: [...missing.values()] };
}
/** What planners said is fine. */
export const fineOn = (db: DB, trip: string): Set<string> => new Set((db.prepare("SELECT key FROM fine WHERE trip_id = ?").all(trip) as { key: string }[]).map((r) => r.key));

/** Half of a day's free credits, so nobody's plan can use up what looking for places needs. */
const MOST_A_DAY = 1500;
/** After it couldn't be reached, it isn't asked again for this long. */
const REST_MS = 5 * 60_000;
/** Finding a place shows which drive to ask about, so it can take a few rounds. */
const ROUNDS = 5;
export type Looker = ReturnType<typeof looker>;
/** Looks up what a trip still needs. `ready` is whether asking could help now. */
export function looker(db: DB, maps: Maps | undefined, clock: () => Date) {
  let resting = 0, day = "", asked = 0;
  const under = new Map<string, Promise<void>>();
  const ready = () => { const now = clock(), today = dayKey(now); if (today !== day) [day, asked] = [today, 0]; return !!maps && now.getTime() >= resting && asked < MOST_A_DAY; };
  const one = (n: Need): Promise<void> => {
    const id = `${n.what} ${n.key}`, going = under.get(id);
    if (going) return going;
    asked++;
    const p = n.ask(maps!).then((v) => keep(db, n.what, n.key, v, clock()), (e) => { resting = clock().getTime() + REST_MS; console.error(e); }).finally(() => under.delete(id));
    under.set(id, p);
    return p;
  };
  const look = async (trip: Trip): Promise<void> => {
    for (let round = 0; round < ROUNDS; round++) {
      const { missing } = checksNow(db, trip, clock());
      if (!missing.length) return;
      // A few at a time, which is what a free key is allowed.
      for (let i = 0; i < missing.length; i += 4) { if (!ready()) return; await Promise.all(missing.slice(i, i + 4).map(one)); }
    }
  };
  return {
    ready,
    look,
    /** The same, for an answer somebody is waiting for. What isn't there in time is there the next time they look. */
    lookFor: (trip: Trip, ms: number): Promise<void> => { let t: ReturnType<typeof setTimeout>; return Promise.race([look(trip), new Promise<void>((done) => { t = setTimeout(done, ms); })]).finally(() => clearTimeout(t)); },
  };
}
