// The stops of a trip that moves around, and notes on its days. Everyone sees both. app.ts checks who's planning.
import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, day, text } from "./check.ts";
import { type Me } from "./trips.ts";
import type { Stop } from "../../shared/types.ts";

export const stopsOf = (db: DB, tripId: string): Stop[] =>
  db.prepare("SELECT id, name, first_day AS firstDay, last_day AS lastDay FROM stops WHERE trip_id = ? ORDER BY first_day").all(tripId) as unknown as Stop[];

export const dayNotesOf = (db: DB, tripId: string): Record<string, string> =>
  Object.fromEntries((db.prepare("SELECT day, note FROM day_notes WHERE trip_id = ? ORDER BY day").all(tripId) as { day: string; note: string }[]).map((r) => [r.day, r.note]));

function dayOfTrip(on: Me, v: unknown, what: string): string {
  const d = day(v, what);
  if (!on.trip.starts_on) throw new HttpError(400, "Pick the trip's dates first.");
  if (!d || d < on.trip.starts_on || d > on.trip.ends_on) throw new HttpError(400, "That day isn't part of the trip.");
  return d;
}

/** An empty note takes it off. */
export function setDayNote(db: DB, on: Me, at: string, b: Body) {
  const d = dayOfTrip(on, at, "The day");
  const note = text(b.note ?? "", "The note", 600);
  if (!note) return void db.prepare("DELETE FROM day_notes WHERE trip_id = ? AND day = ?").run(on.trip.id, d);
  db.prepare("INSERT INTO day_notes (trip_id, day, note) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET note = excluded.note").run(on.trip.id, d, note);
}

/** Adds a stop, or changes one. Two can't have the same day. */
export function saveStop(db: DB, on: Me, id: string | null, b: Body): string {
  const all = stopsOf(db, on.trip.id);
  const old = id ? all.find((s) => s.id === id) : undefined;
  if (id && !old) throw new HttpError(404, "That stop isn't here anymore.");
  const v = (k: keyof Stop) => (k in b ? b[k] : old?.[k]);
  const name = text(v("name"), "The name", 60, true);
  const first = dayOfTrip(on, v("firstDay"), "The first day");
  const last = dayOfTrip(on, v("lastDay"), "The last day");
  if (last < first) throw new HttpError(400, "The last day has to be after the first.");
  const other = all.find((s) => s.id !== id && s.firstDay <= last && first <= s.lastDay);
  if (other) throw new HttpError(409, `${other.name} already has one of those days.`);
  if (id) {
    db.prepare("UPDATE stops SET name = ?, first_day = ?, last_day = ? WHERE id = ?").run(name, first, last, id);
    return id;
  }
  const made = newId();
  db.prepare("INSERT INTO stops (id, trip_id, name, first_day, last_day) VALUES (?, ?, ?, ?, ?)").run(made, on.trip.id, name, first, last);
  return made;
}

export function removeStop(db: DB, on: Me, id: string) {
  tx(db, () => {
    if (!db.prepare("DELETE FROM stops WHERE id = ? AND trip_id = ?").run(id, on.trip.id).changes) throw new HttpError(404, "That stop isn't here anymore.");
    // What people wanted there goes with it.
    db.prepare(`UPDATE people SET wants = json_remove(wants, '$.at."' || ? || '"') WHERE trip_id = ? AND wants IS NOT NULL`).run(id, on.trip.id);
  });
}
