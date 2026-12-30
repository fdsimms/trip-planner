import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, clock, oneOf, text, whole, yes } from "./check.ts";
import { type Me, personIn, planning, setDays } from "./trips.ts";
import { mayChangeCar, mayPickDriver, seatsLeft, seatsTaken, travelNow } from "../../shared/travel.ts";
import { nowIn } from "../../shared/dates.ts";
import { HOWS, WAYS, type Car, type Travel } from "../../shared/types.ts";

// How people get there and home, and who's in which car. Everyone on the trip sees all of it.

export const travelOf = (db: DB, tripId: string): Travel[] =>
  (db.prepare("SELECT t.person_id AS personId, t.way, t.how, t.at, t.note FROM travel t JOIN people p ON p.id = t.person_id WHERE p.trip_id = ? AND p.off_at IS NULL ORDER BY p.rowid, t.way DESC").all(tripId) as unknown as Travel[]).map((t) => ({ ...t }));

export function carsOf(db: DB, tripId: string): Car[] {
  const riding = db.prepare("SELECT cp.car_id, cp.person_id FROM car_people cp JOIN cars c ON c.id = cp.car_id WHERE c.trip_id = ? ORDER BY cp.rowid").all(tripId) as { car_id: string; person_id: string }[];
  return (db.prepare("SELECT * FROM cars WHERE trip_id = ? ORDER BY rowid").all(tripId) as unknown as { id: string; title: string; driver_id: string | null; left_by: string | null; seats: number; note: string; added_by: string | null }[])
    .map((c) => ({ id: c.id, title: c.title, driver: c.driver_id, leftBy: c.left_by, seats: c.seats, note: c.note, addedBy: c.added_by, riders: riding.filter((r) => r.car_id === c.id).map((r) => r.person_id) }));
}

/** Your own, unless you're a planner. `how: null` takes it back. `day` is their first day or last, as under Who's coming. */
export function setTravel(db: DB, on: Me, personId: string, b: Body) {
  const p = personIn(on, personId);
  if (p.id !== on.me.id) planning(on);
  const way = oneOf(b.way, WAYS, "Which way");
  if (b.how == null) return void db.prepare("DELETE FROM travel WHERE person_id = ? AND way = ?").run(p.id, way);
  const said = travelNow(b, travelOf(db, on.trip.id).find((t) => t.personId === p.id && t.way === way));
  const row = [oneOf(said.how, HOWS, "How they're going"), clock(said.at, "The time"), text(said.note, "The note", 200)] as const;
  tx(db, () => {
    if (b.day !== undefined) setDays(db, on, p, { [way === "there" ? "arrives" : "leaves"]: b.day });
    db.prepare("INSERT INTO travel (person_id, way, how, at, note) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET how = excluded.how, at = excluded.at, note = excluded.note").run(p.id, way, ...row);
  });
}

const carIn = (db: DB, on: Me, id: string): Car => {
  const c = carsOf(db, on.trip.id).find((x) => x.id === id);
  if (!c) throw new HttpError(404, "That car isn't here anymore.");
  return c;
};
const mayChange = (car: Car, on: Me) => {
  if (!mayChangeCar(car, on.me.id, on.me.planner)) throw new HttpError(403, "Only the driver, whoever added it or a planner can change that car.");
};
/** The page goes by the day where the trip is, and only offers a seat that's free. So here it's enough that somebody's last day may be over: the latest day it is anywhere. */
const latestDay = (now: Date) => nowIn("Etc/GMT-14", now).day;
export function saveCar(db: DB, on: Me, id: string | null, b: Body, now: Date): string {
  const old = id ? carIn(db, on, id) : undefined;
  if (old) mayChange(old, on);
  else if (carsOf(db, on.trip.id).length >= 30) throw new HttpError(400, "A trip can have up to 30 cars.");
  const driver = "driver" in b ? (b.driver == null || b.driver === "" ? null : personIn(on, b.driver as string).id) : (old?.driver ?? null);
  if (!mayPickDriver(old?.driver ?? null, driver, on.me.id, on.me.planner)) throw new HttpError(403, "Only a planner can put someone else in the driver's seat, or take them out of it.");
  const title = text("title" in b ? b.title : old?.title, "What to call the car", 60, true);
  const note = text("note" in b ? b.note : old?.note, "The note", 200);
  const seats = whole("seats" in b ? b.seats : old?.seats, "The number of seats", 60);
  if (!seats) throw new HttpError(400, "Say how many seats it has, counting the driver's.");
  const taken = seatsTaken({ driver, riders: (old?.riders ?? []).filter((r) => r !== driver) }, on.people, latestDay(now));
  if (seats < taken) throw new HttpError(409, `${taken} people are in it. Take someone out first, or give it more seats.`);
  const made = id ?? newId();
  tx(db, () => {
    if (id) db.prepare("UPDATE cars SET title = ?1, driver_id = ?2, seats = ?3, note = ?4, left_by = CASE WHEN ?2 IS NULL THEN left_by END WHERE id = ?5").run(title, driver, seats, note, id);
    else db.prepare("INSERT INTO cars (id, trip_id, title, driver_id, seats, note, added_by) VALUES (?, ?, ?, ?, ?, ?, ?)").run(made, on.trip.id, title, driver, seats, note, on.me.id);
    // The driver has a seat already.
    if (driver) db.prepare("DELETE FROM car_people WHERE car_id = ? AND person_id = ?").run(made, driver);
  });
  return made;
}
export function removeCar(db: DB, on: Me, id: string) {
  mayChange(carIn(db, on, id), on);
  db.prepare("DELETE FROM cars WHERE id = ?").run(id);
}
/** Gets in or out. Yourself, unless a planner is doing it for someone. */
export function setRiding(db: DB, on: Me, id: string, b: Body, now: Date) {
  const car = carIn(db, on, id);
  const who = b.person === undefined ? on.me.id : personIn(on, b.person as string).id;
  if (who !== on.me.id) planning(on);
  if (who === car.driver) throw new HttpError(409, "The driver is in it already. Change the driver first.");
  if (!yes(b.riding)) return void db.prepare("DELETE FROM car_people WHERE car_id = ? AND person_id = ?").run(id, who);
  if (car.riders.includes(who)) return;
  if (!seatsLeft(car, on.people, latestDay(now))) throw new HttpError(409, "That car is full.");
  db.prepare("INSERT INTO car_people (car_id, person_id) VALUES (?, ?)").run(id, who);
}
