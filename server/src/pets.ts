import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, oneOf, text, whole, yes } from "./check.ts";
import type { Me } from "./trips.ts";
import { mayChangePet } from "../../shared/pets.ts";
import { PET_KINDS, WEIGHT_UNITS, type Item, type Pet, type Weight } from "../../shared/types.ts";

// Pets that are coming, and who's bringing each. Everyone on the trip sees them.

const MOST_PETS = 10;

/** A pet's weight, or a place's limit: to a tenth, as it was typed. */
export function cleanWeight(v: unknown, what: string): Weight | null {
  const { amount, unit } = (v ?? {}) as Record<string, unknown>;
  if (amount == null || amount === "") return null;
  if (typeof amount !== "number" || !(amount > 0) || amount > 2000) throw new HttpError(400, `${what} has to be a number above 0.`);
  return { amount: Math.max(0.1, Math.round(amount * 10) / 10), unit: oneOf(unit, WEIGHT_UNITS, `${what}, in pounds or kilograms`) };
}

/** A pet whose people have all been taken off isn't coming either. It's kept, and is back once one of them is. */
export function petsOf(db: DB, tripId: string): Pet[] {
  const who = db.prepare("SELECT pp.pet_id, pp.person_id FROM pet_people pp JOIN people p ON p.id = pp.person_id WHERE p.trip_id = ? AND p.off_at IS NULL ORDER BY p.rowid").all(tripId) as { pet_id: string; person_id: string }[];
  return (db.prepare("SELECT * FROM pets WHERE trip_id = ? ORDER BY rowid").all(tripId) as unknown as (Omit<Pet, "good" | "people" | "weight"> & { good: number; weight: number | null; weight_unit: Weight["unit"] })[])
    .map((p) => ({ id: p.id, name: p.name, kind: p.kind, color: p.color, weight: p.weight == null ? null : { amount: p.weight, unit: p.weight_unit }, note: p.note, good: !!p.good, people: who.filter((w) => w.pet_id === p.id).map((w) => w.person_id) })).filter((p) => p.people.length);
}
const petIn = (db: DB, on: Me, id: string): Pet => {
  const p = petsOf(db, on.trip.id).find((x) => x.id === id);
  if (!p) throw new HttpError(404, "That pet isn't on the trip anymore.");
  return p;
};
const mayChange = (pet: Pet, on: Me) => {
  if (!mayChangePet(pet, on.me.id, on.me.planner)) throw new HttpError(403, `Only whoever is bringing ${pet.name}, or someone planning the trip, can change that.`);
};

export function savePet(db: DB, on: Me, id: string | null, b: Body): string {
  const old = id ? petIn(db, on, id) : undefined, pets = petsOf(db, on.trip.id);
  if (old) mayChange(old, on);
  else if (pets.length >= MOST_PETS) throw new HttpError(400, `A trip can have up to ${MOST_PETS} pets.`);
  const name = text("name" in b ? b.name : old?.name, "The pet's name", 30, true);
  const kind = oneOf("kind" in b ? b.kind : (old?.kind ?? "dog"), PET_KINDS, "What kind of pet it is");
  const note = text("note" in b ? b.note : old?.note, "What a host should know", 200);
  const weight = "weight" in b ? cleanWeight(b.weight, `${name}'s weight`) : (old?.weight ?? null);
  const people = "people" in b ? [...new Set(Array.isArray(b.people) ? (b.people as string[]) : [])] : (old?.people ?? []);
  if (people.some((p) => !on.people.some((x) => x.id === p))) throw new HttpError(400, "Pick people who are on the trip.");
  if (!people.length) throw new HttpError(400, `Pick who's bringing ${name}.`);
  if (!old && !on.me.planner && !people.includes(on.me.id)) throw new HttpError(403, "You can add a pet that you're bringing. Someone planning the trip can add one for somebody else.");
  // One that nobody else has, when there is one.
  const taken = [...pets, ...on.people].map((x) => x.color), free = [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !taken.includes(c)) ?? (pets.length + 4) % 8;
  const color = "color" in b ? (whole(b.color, "The color", 7) ?? 0) : (old?.color ?? free);
  const made = id ?? newId();
  tx(db, () => {
    if (id) db.prepare("UPDATE pets SET name = ?, kind = ?, color = ?, weight = ?, weight_unit = ?, note = ? WHERE id = ?").run(name, kind, color, weight?.amount ?? null, weight?.unit ?? "lb", note, id);
    else db.prepare("INSERT INTO pets (name, kind, color, weight, weight_unit, note, id, trip_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(name, kind, color, weight?.amount ?? null, weight?.unit ?? "lb", note, made, on.trip.id);
    if (!("people" in b)) return;
    // Somebody who isn't coming keeps their place with it, for if they come after all.
    db.prepare("DELETE FROM pet_people WHERE pet_id = ? AND person_id IN (SELECT id FROM people WHERE off_at IS NULL)").run(made);
    for (const p of people) db.prepare("INSERT INTO pet_people (pet_id, person_id) VALUES (?, ?)").run(made, p);
  });
  return made;
}
export function removePet(db: DB, on: Me, id: string) {
  mayChange(petIn(db, on, id), on);
  db.prepare("DELETE FROM pets WHERE id = ?").run(id);
}
/** Who's a good dog? Anyone on the trip can answer for it, and there's one answer. */
export const sayGood = (db: DB, on: Me, id: string, b: Body) => void db.prepare("UPDATE pets SET good = ? WHERE id = ?").run(yes(b.good) ? 1 : 0, petIn(db, on, id).id);

/** Which pets can come to something, with what was sent over what was said before. "unknown" takes back what was said. */
export function cleanPets(db: DB, tripId: string, old: Item["pets"], sent: unknown): NonNullable<Item["pets"]> {
  if (sent === undefined) return old ?? {};
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) throw new HttpError(400, "Say which pets can come.");
  const here = petsOf(db, tripId), out = { ...old };
  for (const [id, v] of Object.entries(sent)) {
    if (!here.some((p) => p.id === id)) continue;
    const said = oneOf(v, ["yes", "no", "unknown"], "Whether a pet can come");
    if (said === "unknown") delete out[id];
    else out[id] = said;
  }
  return out;
}
