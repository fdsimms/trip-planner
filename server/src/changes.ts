// Writing down what changed on a trip, and saying what's new to someone. One place compares the trip before and after every change, in the app and
// through Claude, so nothing that changes it has to remember to say so.
import { type DB, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Body } from "./check.ts";
import { costsOf, itemsOf, type Me, type PersonRow, phoneBy, planning, tripView } from "./trips.ts";
import { roomsOf, staysOf } from "./stays.ts";
import { carsOf } from "./travel.ts";
import { allTickets } from "./tickets.ts";
import { newsFor } from "./news.ts";
import { petsOf } from "./pets.ts";
import { allJobs } from "./jobs.ts";
import { type AllChanges, affects, asGuests, type Change, type ChangeTrip, changesBetween, fold, keyOf, statesOf, stillSo, type Told } from "../../shared/changes.ts";
import type { TripView } from "../../shared/types.ts";

/** Everything that's compared, or null once the trip itself is gone. */
function asItIs(db: DB, tripId: string) {
  const trip = db.prepare("SELECT starts_on, ends_on FROM trips WHERE id = ?").get(tripId) as { starts_on: string; ends_on: string } | undefined;
  if (!trip) return null;
  const all = db.prepare("SELECT id, name, off_at, purse, phone_by, phone_at FROM people WHERE trip_id = ? ORDER BY rowid").all(tripId) as Pick<PersonRow, "id" | "name" | "off_at" | "purse" | "phone_by" | "phone_at">[];
  return statesOf({
    startsOn: trip.starts_on || null, endsOn: trip.ends_on || null, people: all.filter((p) => !p.off_at).map((p) => ({ ...p, phoneBy: phoneBy(p) })), off: all.filter((p) => p.off_at),
    items: itemsOf(db, tripId), stays: staysOf(db, tripId).map((s) => ({ ...s.facts, id: s.id, rooms: roomsOf(db, s.id) })), cars: carsOf(db, tripId), costs: costsOf(db, tripId), tickets: allTickets(db, tripId), pets: petsOf(db, tripId), jobs: allJobs(db, tripId),
  });
}

/** Does something to a trip and writes down what it changed, both or neither. What a function does after it first waits for something isn't seen. */
export function tracked<R>(db: DB, on: Me, at: string, fn: () => R): R {
  return tx(db, () => {
    const was = asItIs(db, on.trip.id);
    const out = fn();
    const now = asItIs(db, on.trip.id);
    if (was && now) {
      const add = db.prepare("INSERT INTO changes (trip_id, what, thing_id, who, before, after, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      const text = (s: unknown) => (s == null ? null : JSON.stringify(s));
      for (const c of changesBetween(was, now)) add.run(on.trip.id, c.what, c.id, c.who, text(c.before), text(c.after), on.me.id, at);
    }
    return out;
  });
}

/** Every change this person may know of since then, oldest first. That somebody's number was put in for them is only for that person. */
function rowsFor(db: DB, on: Me, since: string): Change[] {
  const rows = (db.prepare("SELECT what, thing_id, who, before, after, by, at FROM changes WHERE trip_id = ? AND at > ? AND (what != 'phone' OR who = ?) ORDER BY seq").all(on.trip.id, since, on.me.id) as { what: string; thing_id: string; who: string | null; before: string | null; after: string | null; by: string | null; at: string }[])
    .map((r) => ({ what: r.what, id: r.thing_id, who: r.who, before: r.before && JSON.parse(r.before), after: r.after && JSON.parse(r.after), by: r.by, at: r.at }) as Change);
  if (on.me.planner || !rows.length) return rows;
  return asGuests(rows, new Set(staysOf(db, on.trip.id).filter((s) => !s.facts.shown).map((s) => s.id)), on.me.id);
}

/** What's new to someone since they last looked, newest first: what others did, to what they're told about. `trip` is what they're sent. */
export function newFor(db: DB, on: Me, trip: ChangeTrip & Pick<TripView, "startsOn" | "endsOn">): Change[] {
  const seen = new Map((db.prepare("SELECT thing_id, at FROM news_seen WHERE person_id = ?").all(on.me.id) as { thing_id: string; at: string }[]).map((s) => [s.thing_id, s.at]));
  // Whoever opens the trip for the first time sees it all as it is now, so nothing from before that is new to them.
  const since = [on.person.joined_at ?? "", seen.get("all") ?? ""].sort().at(-1)!;
  const rows = rowsFor(db, on, since).filter((c) => c.at > (seen.get(c.id) ?? ""));
  if (!rows.length) return [];
  // Someone who changed a thing themselves has seen it as it was then.
  const own = new Map(rows.map((c, n) => [keyOf(c), c.by === on.me.id ? n : -1] as const).filter(([, n]) => n >= 0));
  const theirs = stillSo(fold(rows.filter((c, n) => n > (own.get(keyOf(c)) ?? -1))), statesOf(trip));
  return on.me.planner ? theirs : theirs.filter((c) => affects(c, on.me.id, trip));
}

const toldOf = (on: Me): Told | null => (on.me.planner && on.trip.told ? JSON.parse(on.trip.told) : null);
/** The What changed page: all of them since the day these started being written down. */
export function allChanges(db: DB, on: Me): AllChanges {
  const trip = tripView(db, on);
  return { changes: rowsFor(db, on, ""), news: newsFor(db, on, trip.stays, trip.dates, "all"), told: toldOf(on) };
}

/** A planner has sent the group what changed, so the next text starts from there. `upTo` is the last change their page had. */
export function toldGroup(db: DB, on: Me, b: Body, at: string) {
  planning(on);
  const upTo = String(b.upTo ?? "");
  if (!db.prepare("SELECT 1 FROM changes WHERE trip_id = ? AND at = ?").get(on.trip.id, upTo)) throw new HttpError(400, "Couldn't tell which changes that was. Open the page again.");
  // Two planners can send one at nearly the same time, and the older one doesn't bring back what the newer one said.
  const was = toldOf(on);
  if (was && was.upTo > upTo) return;
  db.prepare("UPDATE trips SET told = ? WHERE id = ?").run(JSON.stringify({ at, by: on.me.id, upTo } satisfies Told), on.trip.id);
}
