import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, clock, day, link, text, whole, yes } from "./check.ts";
import { itemsOf, type Me } from "./trips.ts";
import { mergeList } from "../../shared/edits.ts";
import { isTaxi } from "../../shared/flights.ts";
import { appNamed } from "../../shared/rideApps.ts";
import { mayChangeRide, mayChangeTaxi, rideTitle, TAXI } from "../../shared/taxis.ts";
import type { Item, LocalTaxi } from "../../shared/types.ts";

// Taxis and rideshares: rides on the plan, and the companies, drivers and apps the group added. Everyone on the trip sees both, and anyone can add either
// (the owner's choice, 31 December 2026). A ride is an item on the plan that isn't only a planner's to change, because everyone gets themselves to the airport.

const MOST_TAXIS = 30;

/** Plans a ride, or changes one. What isn't sent stays as it was. */
export function saveRide(db: DB, on: Me, id: string | null, b: Body): string {
  const old = id ? itemsOf(db, on.trip.id).find((i) => i.id === id) : undefined;
  if (id && !old) throw new HttpError(404, "That ride isn't here anymore.");
  if (old && !mayChangeRide(old, on.me.id, on.me.planner)) throw new HttpError(403, "Only the people in this ride, whoever added it and someone planning the trip can change it.");
  const typed = (k: "airline" | "to", what: string, max: number) => text(b[k], what, max) || text(old?.[k], what, max, true);
  const said = typed("airline", "Which taxi or app it is", 40), known = taxisOf(db, on.trip.id).find((t) => t.name.toLowerCase() === said.toLowerCase())?.name ?? appNamed(said)?.name;
  // Spelled the way the list has it, however it was typed.
  const by = known ?? (said.toLowerCase() === TAXI.toLowerCase() ? TAXI : said), to = typed("to", "Where it goes", 60), title = rideTitle(by, to);
  if (old && "title" in b && text(b.title, "The name", 100) !== old.title) throw new HttpError(400, "A ride is named after which one it is and where it goes. Change those instead.");
  const v = <K extends "at" | "place" | "note" | "confirmation" | "book" | "url">(k: K) => (k in b ? b[k] : old?.[k]);
  const d = day("day" in b ? b.day : old?.day, "The day"), draft = d ? null : whole("draftDay" in b ? b.draftDay : old?.draftDay, "The day of the draft", 90) || null;
  if (on.trip.starts_on ? !d : !d && !draft) throw new HttpError(400, "Pick the day of the ride.");
  if (d && (!on.trip.starts_on || d < on.trip.starts_on || d > on.trip.ends_on)) throw new HttpError(400, "That day isn't part of the trip.");
  const here = new Set(on.people.map((p) => p.id)), had = old?.in ?? [];
  const list = (x: unknown) => [...new Set(Array.isArray(x) ? (x as string[]) : [])];
  // Somebody else can have put themselves in it since the page was opened.
  const who = "who" in b ? mergeList("whoWas" in b ? list(b.whoWas) : had, list(b.who), had) : old ? had : [on.me.id];
  if (who.some((p) => !here.has(p) && !had.includes(p))) throw new HttpError(400, "Pick people who are on the trip.");
  if (!who.some((p) => here.has(p))) throw new HttpError(400, "Pick who's in it. If nobody is, take the ride off the plan.");
  const place = text(v("place"), "The address", 200), spot = spotFor(b, old, place), book = yes(v("book"));
  const row = [by, to, title, d, draft, clock(v("at"), "The time it picks you up"), place, text(v("note"), "The note", 600), link(v("url")), text(v("confirmation"), "The confirmation number", 60), book ? 1 : 0, spot?.lat ?? null, spot?.lng ?? null] as const;
  const made = id ?? newId();
  tx(db, () => {
    if (id) db.prepare("UPDATE items SET airline = ?, to_place = ?, title = ?, day = ?, draft_day = ?, at = ?, place = ?, note = ?, url = ?, confirmation = ?, book = ?, lat = ?, lng = ?, booker = CASE WHEN ?11 THEN booker END WHERE id = ?14").run(...row, id);
    else db.prepare("INSERT INTO items (airline, to_place, title, day, draft_day, at, place, note, url, confirmation, book, lat, lng, kind, id, trip_id, added_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'taxi', ?, ?, ?)").run(...row, made, on.trip.id, on.me.id);
    // Somebody who isn't coming keeps their place in it, for if they come after all.
    db.prepare("DELETE FROM item_people WHERE item_id = ? AND person_id IN (SELECT id FROM people WHERE off_at IS NULL)").run(made);
    for (const p of who) db.prepare("INSERT INTO item_people (item_id, person_id, coming) VALUES (?, ?, 1) ON CONFLICT DO NOTHING").run(made, p);
  });
  return made;
}
/** The spot somebody picked for it. It goes with the words it was picked for. */
function spotFor(b: Body, old: Omit<Item, "talk"> | undefined, place: string): { lat: number; lng: number } | null {
  if (!("drop" in b)) return old && old.place === place ? (old.drop ?? null) : null;
  if (b.drop == null) return null;
  const { lat, lng } = b.drop as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) throw new HttpError(400, "That spot isn't on the map.");
  return { lat, lng };
}
/** A ride always has somebody in it, so the last one can't only step out. */
export function keepsSomeone(db: DB, on: Me, id: string, person: string) {
  const i = itemsOf(db, on.trip.id).find((x) => x.id === id);
  if (i && isTaxi(i.kind) && !i.in.some((p) => p !== person && on.people.some((x) => x.id === p))) throw new HttpError(409, "Nobody else is in this ride. Take it off the plan instead.");
}

export const taxisOf = (db: DB, tripId: string): LocalTaxi[] =>
  db.prepare("SELECT id, name, phone, url, note, added_by AS addedBy FROM taxis WHERE trip_id = ? ORDER BY rowid").all(tripId) as unknown as LocalTaxi[];
const taxiIn = (db: DB, on: Me, id: string): LocalTaxi => {
  const t = taxisOf(db, on.trip.id).find((x) => x.id === id);
  if (!t) throw new HttpError(404, "That isn't on the list anymore.");
  if (!mayChangeTaxi(t, on.me.id, on.me.planner)) throw new HttpError(403, "Only the person who added this, or someone planning the trip, can change it.");
  return t;
};
/** A taxi company, a driver or an app that people use there. */
export function saveTaxi(db: DB, on: Me, id: string | null, b: Body): string {
  const old = id ? taxiIn(db, on, id) : undefined, all = taxisOf(db, on.trip.id);
  if (!old && all.length >= MOST_TAXIS) throw new HttpError(400, `A trip can have up to ${MOST_TAXIS} of these.`);
  const v = (k: "name" | "phone" | "url" | "note") => (k in b ? b[k] : old?.[k]);
  const name = text(v("name"), "The name", 40, true), phone = text(v("phone"), "The phone number", 30), url = link(v("url")), note = text(v("note"), "The note", 200);
  if (name.toLowerCase() === TAXI.toLowerCase()) throw new HttpError(400, "Say which taxi it is, such as the company's name.");
  if (all.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, `${name} is already on the list.`);
  if (phone && !/^\+?[\d\s().-]{3,}$/.test(phone)) throw new HttpError(400, "The phone number can only have numbers in it, such as 902-555-0142.");
  if (id) {
    tx(db, () => {
      db.prepare("UPDATE taxis SET name = ?, phone = ?, url = ?, note = ? WHERE id = ?").run(name, phone, url, note, id);
      // A ride with it is found by its name.
      for (const i of itemsOf(db, on.trip.id)) if (isTaxi(i.kind) && i.airline === old!.name && name !== old!.name) db.prepare("UPDATE items SET airline = ?, title = ? WHERE id = ?").run(name, rideTitle(name, i.to), i.id);
    });
    return id;
  }
  const made = newId();
  db.prepare("INSERT INTO taxis (id, trip_id, name, phone, url, note, added_by) VALUES (?, ?, ?, ?, ?, ?, ?)").run(made, on.trip.id, name, phone, url, note, on.me.id);
  return made;
}
/** A ride that was planned with it stays as it is. */
export function removeTaxi(db: DB, on: Me, id: string) {
  db.prepare("DELETE FROM taxis WHERE id = ?").run(taxiIn(db, on, id).id);
}
