import { type DB, newId } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, oneOf, text, whole, yes } from "./check.ts";
import type { Me } from "./trips.ts";
import { CURRENCIES, type Planned } from "../../shared/types.ts";
import { MOST_CENTS, amountProblem } from "../../shared/costs.ts";
import { payers } from "../../shared/asked.ts";

// What the trip is expected to cost. Everyone sees it, only planners change it, and it never counts toward who owes whom.

const all = (db: DB, tripId: string): Planned[] =>
  (db.prepare("SELECT * FROM planned WHERE trip_id = ? ORDER BY rowid").all(tripId) as unknown as (Omit<Planned, "each" | "split"> & { each: number; split: string })[])
    .map((p) => ({ id: p.id, title: p.title, cents: p.cents, each: !!p.each, currency: p.currency, split: JSON.parse(p.split) }));

/** Between who's coming. One that was only for people who aren't anymore is left out, rather than turning into everyone's, and is back if they are. */
export const plannedOf = (db: DB, on: Me): Planned[] =>
  all(db, on.trip.id).flatMap((p) => { const split = p.split.filter((id) => on.people.some((x) => x.id === id)); return p.split.length && !split.length ? [] : [{ ...p, split }]; });

const plannedIn = (db: DB, on: Me, id: string) => {
  const p = plannedOf(db, on).find((x) => x.id === id);
  if (!p) throw new HttpError(404, "That cost isn't here anymore.");
  return p;
};

/** app.ts and mcp.ts check who's planning first. */
export function savePlanned(db: DB, on: Me, id: string | null, sent: Body): string {
  // A field that isn't sent stays as it was.
  const b: Body = id ? { ...plannedIn(db, on, id), ...sent } : sent;
  const cents = whole(b.cents, "The amount", MOST_CENTS);
  if (!cents) throw new HttpError(400, "Type how much you expect it to be.");
  const split = [...new Set(Array.isArray(b.split) ? (b.split as string[]) : [])];
  if (split.some((p) => !on.people.some((x) => x.id === p))) throw new HttpError(400, "Pick people who are on the trip.");
  const currency = oneOf(b.currency, CURRENCIES, "The currency");
  const parts = amountProblem(cents, currency);
  if (parts) throw new HttpError(400, parts);
  // Everyone who pays, by name, is kept as everyone, so whoever joins later is counted too. A child is only in it by name.
  const everyone = payers(on.people);
  const row = [text(b.title, "What it is", 80, true), cents, yes(b.each) ? 1 : 0, currency, JSON.stringify(split.length === everyone.length && everyone.every((p) => split.includes(p.id)) ? [] : split)] as const;
  if (id) {
    db.prepare("UPDATE planned SET title = ?, cents = ?, each = ?, currency = ?, split = ? WHERE id = ?").run(...row, id);
    return id;
  }
  const made = newId();
  db.prepare("INSERT INTO planned (title, cents, each, currency, split, id, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?)").run(...row, made, on.trip.id);
  return made;
}
export function removePlanned(db: DB, on: Me, id: string) {
  plannedIn(db, on, id);
  db.prepare("DELETE FROM planned WHERE id = ?").run(id);
}
/** Someone deleted is taken out of what was for some people. What was only for them goes, rather than turning into everyone's. */
export function leavePlanned(db: DB, tripId: string, person: string) {
  for (const p of all(db, tripId).filter((x) => x.split.includes(person))) {
    const rest = p.split.filter((x) => x !== person);
    if (rest.length) db.prepare("UPDATE planned SET split = ? WHERE id = ?").run(JSON.stringify(rest), p.id);
    else db.prepare("DELETE FROM planned WHERE id = ?").run(p.id);
  }
}
