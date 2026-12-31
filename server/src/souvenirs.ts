// Presents and keepsakes. Someone's own are sent to them alone, planners included, because a present may be for somebody on the trip.
import { type DB, newId } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, oneOf, text, whole, yes } from "./check.ts";
import { type Me } from "./trips.ts";
import { amountProblem } from "../../shared/costs.ts";
import { CURRENCIES, type Currency, type Souvenir } from "../../shared/types.ts";

interface Row { id: string; owner_id: string | null; who: string; what: string; stop_id: string | null; cents: number | null; currency: Currency | null; got: number; get_by: string | null; left_by: string | null }

const asSouvenir = (r: Row): Souvenir => ({ id: r.id, mine: !!r.owner_id, who: r.who, what: r.what, stopId: r.stop_id, cents: r.cents, currency: r.currency, got: !!r.got, getBy: r.get_by, leftBy: r.left_by });

export const souvenirsOf = (db: DB, tripId: string, me: string): Souvenir[] =>
  (db.prepare("SELECT * FROM souvenirs WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?) ORDER BY rowid").all(tripId, me) as unknown as Row[]).map(asSouvenir);

/** What can be typed about one, checked. */
function checked(db: DB, on: Me, v: Body, shared: boolean) {
  const who = text(v.who, "The name", 60), what = text(v.what, "What it is", 80);
  if (shared && who) throw new HttpError(400, "Something for the group isn't for one person.");
  if (!who && !what) throw new HttpError(400, shared ? "Say what it is." : "Say who it's for, or what it is.");
  const stop = typeof v.stopId === "string" && v.stopId ? v.stopId : null;
  if (stop && !db.prepare("SELECT 1 FROM stops WHERE id = ? AND trip_id = ?").get(stop, on.trip.id)) throw new HttpError(409, "That stop isn't here anymore.");
  const cents = whole(v.cents, "The price", 1_000_000_000);
  const currency = cents == null ? null : oneOf(v.currency, CURRENCIES, "The currency");
  const wrong = currency && amountProblem(cents!, currency);
  if (wrong) throw new HttpError(400, wrong);
  return [who, what, stop, cents, currency] as const;
}

/** A device names what it adds, so sending the same thing twice on a bad signal adds it once. */
export function addSouvenir(db: DB, on: Me, b: Body): string | null {
  const id = typeof b.id === "string" && /^[\w-]{12}$/.test(b.id) ? b.id : newId();
  if (db.prepare("SELECT 1 FROM souvenirs WHERE id = ?").get(id)) return null;
  const n = (db.prepare("SELECT COUNT(*) AS n FROM souvenirs WHERE trip_id = ?").get(on.trip.id) as { n: number }).n;
  if (n >= 1000) throw new HttpError(400, "The souvenir list is full.");
  db.prepare("INSERT INTO souvenirs (id, trip_id, owner_id, who, what, stop_id, cents, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, on.trip.id, yes(b.shared) ? null : on.me.id, ...checked(db, on, b, yes(b.shared)));
  return id;
}

const oneIn = (db: DB, on: Me, id: string): Row => {
  const r = db.prepare("SELECT * FROM souvenirs WHERE id = ? AND trip_id = ? AND (owner_id IS NULL OR owner_id = ?)").get(id, on.trip.id, on.me.id) as Row | undefined;
  if (!r) throw new HttpError(404, "That isn't on the list anymore.");
  return r;
};

/** Changes what's sent: what it is, `get` for saying you'll get one of the group's, and `got` for having it. */
export function changeSouvenir(db: DB, on: Me, id: string, b: Body) {
  const r = oneIn(db, on, id);
  if (["who", "what", "stopId", "cents", "currency"].some((k) => k in b)) {
    const was: Body = { who: r.who, what: r.what, stopId: r.stop_id, cents: r.cents, currency: r.currency };
    db.prepare("UPDATE souvenirs SET who = ?, what = ?, stop_id = ?, cents = ?, currency = ? WHERE id = ?").run(...checked(db, on, { ...was, ...b }, !r.owner_id), id);
  }
  let getter = r.get_by;
  if ("get" in b && !r.owner_id) {
    if (getter && getter !== on.me.id && !on.me.planner) throw new HttpError(409, `${on.people.find((p) => p.id === getter)?.name ?? "Someone"} is already getting that.`);
    getter = yes(b.get) ? on.me.id : null;
    // Somebody else having it says nothing about whoever takes over. Sent twice, it stays as it was.
    if (getter !== r.get_by) db.prepare("UPDATE souvenirs SET get_by = ?1, got = 0, left_by = CASE WHEN ?1 IS NULL THEN left_by END WHERE id = ?2").run(getter, id);
  }
  if ("got" in b) {
    if (!r.owner_id && getter !== on.me.id) throw new HttpError(403, "Only the person getting that can check it off.");
    db.prepare("UPDATE souvenirs SET got = ? WHERE id = ?").run(yes(b.got) ? 1 : 0, id);
  }
}

export function removeSouvenir(db: DB, on: Me, id: string) {
  oneIn(db, on, id);
  db.prepare("DELETE FROM souvenirs WHERE id = ?").run(id);
}
