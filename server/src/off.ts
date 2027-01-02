import { type DB, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, text } from "./check.ts";
import { costsOf, type Me, personIn, planning, writeSplit } from "./trips.ts";
import { leavingMail, type Mail } from "./mail.ts";
import { leavePlanned } from "./planned.ts";
import { settleUp } from "../../shared/costs.ts";
import { pursesOf } from "../../shared/purse.ts";
import { ownLines, without } from "../../shared/off.ts";
import type { Person, TripView } from "../../shared/types.ts";

// Someone who isn't coming anymore. They're kept, with what they paid, owe and said, so nobody's share is lost and they can be put back. Everything
// else goes by who's coming: `Me.people` is them alone, and `Me.off` is the rest.

/** Whether someone is part of anything on their trip, so taking them off keeps them. Somebody added by mistake isn't, and is just deleted. */
export const isPartOfIt = (db: DB, id: string): boolean => {
  const own = ["answers", "votes", "date_answers", "comments", "item_people", "travel", "car_people", "room_people", "sent", "tickets", "pet_people", "packed_own"].map((t) => `EXISTS (SELECT 1 FROM ${t} WHERE person_id = p.id)`);
  return !!(db.prepare(`SELECT p.joined_at IS NOT NULL OR p.wants IS NOT NULL OR p.leaving IS NOT NULL OR ${own.join(" OR ")}
    OR EXISTS (SELECT 1 FROM cars WHERE driver_id = p.id) OR EXISTS (SELECT 1 FROM packing WHERE brought_by = p.id)
    OR EXISTS (SELECT 1 FROM souvenirs WHERE get_by = p.id) OR EXISTS (SELECT 1 FROM jobs WHERE who = p.id) OR EXISTS (SELECT 1 FROM items WHERE booker = p.id)
    OR EXISTS (SELECT 1 FROM costs c WHERE c.trip_id = p.trip_id AND (c.paid_by = p.id OR EXISTS (SELECT 1 FROM json_each(c.split) j WHERE j.value = p.id))) AS part FROM people p WHERE p.id = ?`).get(id) as { part: number }).part;
};

/** Takes someone off. `out` is the costs they don't pay their part of anymore. Everything not named stays theirs, such as one added since the page was opened. */
export function takeOff(db: DB, on: Me, id: string, b: Body, at: string) {
  personIn(planning(on), id);
  if (id === on.me.id) throw new HttpError(400, "You can't take yourself off the trip you're planning.");
  const out = b.out ?? [];
  if (!Array.isArray(out)) throw new HttpError(400, "Say which costs they don't pay for anymore.");
  tx(db, () => {
    if (!isPartOfIt(db, id)) {
      leavePlanned(db, on.trip.id, id);
      return void db.prepare("DELETE FROM people WHERE id = ?").run(id);
    }
    for (const c of costsOf(db, on.trip.id)) if (!c.payback && c.split.includes(id) && out.includes(c.id)) writeSplit(db, without(c, id));
    // What they said stays, for if they come after all. What somebody else could need is free: their bed, their seat, what they were bringing.
    db.prepare("DELETE FROM room_people WHERE person_id = ?").run(id);
    db.prepare("DELETE FROM car_people WHERE person_id = ?").run(id);
    db.prepare("UPDATE cars SET left_by = driver_id, driver_id = NULL WHERE driver_id = ?").run(id);
    db.prepare("UPDATE packing SET left_by = brought_by, brought_by = NULL, packed = 0 WHERE brought_by = ?").run(id);
    // One they already have stays theirs to have got.
    db.prepare("UPDATE souvenirs SET left_by = get_by, get_by = NULL WHERE get_by = ? AND got = 0").run(id);
    db.prepare("UPDATE jobs SET left_by = who, who = NULL WHERE who = ? AND done = 0").run(id);
    db.prepare("UPDATE items SET booker = NULL WHERE booker = ?").run(id);
    db.prepare("UPDATE people SET off_at = ?, planner = 0, leaving = NULL, home = '' WHERE id = ?").run(at, id);
  });
}

/** Someone is coming after all. What they'd said counts again, and so does what they were bringing or driving, unless somebody took over. */
export function putBack(db: DB, on: Me, id: string) {
  const p = planning(on).off.find((x) => x.id === id);
  // Two planners can both do it.
  if (!p && on.people.some((x) => x.id === id)) return;
  if (!p) throw new HttpError(404, "They aren't on this trip anymore.");
  if (on.people.length >= 30) throw new HttpError(400, "A trip can have up to 30 people.");
  tx(db, () => {
    db.prepare("UPDATE people SET off_at = NULL WHERE id = ?").run(id);
    // The car can have filled up since.
    db.prepare("UPDATE cars SET driver_id = left_by, left_by = NULL WHERE left_by = ? AND driver_id IS NULL AND seats > (SELECT COUNT(*) FROM car_people WHERE car_id = cars.id)").run(id);
    db.prepare("UPDATE packing SET brought_by = left_by, left_by = NULL WHERE left_by = ? AND brought_by IS NULL").run(id);
    db.prepare("UPDATE souvenirs SET get_by = left_by, left_by = NULL WHERE left_by = ? AND get_by IS NULL").run(id);
    db.prepare("UPDATE jobs SET who = left_by, left_by = NULL WHERE left_by = ? AND who IS NULL").run(id);
  });
}

/**
 * Someone tells the planners they're not coming anymore, with a note or "", or takes that back (null). It changes nothing else until a planner takes
 * them off and settles the costs (the owner's choice, 30 December 2026, over only planners doing any of it). A planner can clear what somebody said.
 * Answers with the emails to send about it.
 */
export function sayLeaving(db: DB, on: Me, b: Body, url: string, /** Whether a planner gets a notification about it instead (notify.ts). */ pushed: (person: string) => boolean): Mail[] {
  const who = b.person === undefined ? on.person : personIn(on, String(b.person));
  if (who.id !== on.me.id) planning(on);
  if (b.leaving == null) { db.prepare("UPDATE people SET leaving = NULL WHERE id = ?").run(who.id); return []; }
  if (who.id !== on.me.id) throw new HttpError(403, `Only ${who.name} can say that. You can take ${who.name} off the trip.`);
  if (who.planner && !on.people.some((p) => p.planner && p.id !== who.id)) throw new HttpError(409, "You're the only one planning this trip. Make somebody else a planner first.");
  const note = text(b.leaving, "Your note", 300);
  db.prepare("UPDATE people SET leaving = ? WHERE id = ?").run(note, who.id);
  // Changing the note isn't saying it again.
  return who.leaving == null ? leavingMails(on, note, url, pushed) : [];
}
/** An email to each planner that someone isn't coming anymore (the owner's choice, 30 December 2026, over only showing it on their Home). The same switch
 *  turns it off as the one about places. It goes to Who's coming and not to taking them off, because they can have changed their mind since. */
const leavingMails = (on: Me, note: string, url: string, pushed: (person: string) => boolean): Mail[] =>
  on.people.filter((p) => p.planner && p.id !== on.me.id && p.email && !p.no_alerts && !pushed(p.id))
    .map((p) => leavingMail(p.email!, { name: on.me.name, trip: on.trip.title, note, link: `${url}/#/t/${on.trip.id}/people`, stop: `${url}/#/t/${on.trip.id}/email` }));

/** What someone who isn't coming is sent: what they owe or are owed and how it adds up, and who to ask to be put back. Nothing about the trip but its name and dates. */
export function offView(db: DB, on: Me): TripView {
  const { trip, person } = on;
  const costs = costsOf(db, trip.id);
  const owes = settleUp(costs, pursesOf(on.people, person.id)).filter((o) => o.from === person.id || o.to === person.id);
  const lines = ownLines(costs, person.id);
  const named = new Set([...owes.flatMap((o) => [o.from, o.to]), ...lines.map((l) => l.who)]);
  const owed = new Set(owes.map((o) => o.to));
  const one = (p: Me["person"]): Person => ({
    id: p.id, name: p.name, color: p.color, planner: !!p.planner, joined: true, app: p.app, arrives: null, leaves: null, email: p.id === person.id ? p.email : null, ready: true, wants: null,
    pay: p.pay && (p.id === person.id || owed.has(p.id)) ? JSON.parse(p.pay) : {},
  });
  // The rest is empty and not left out, because a page that was open when they were taken off still reads it.
  return {
    id: trip.id, title: trip.title, scene: trip.scene, startsOn: trip.starts_on || null, endsOn: trip.ends_on || null, timeZone: trip.time_zone, currencies: JSON.parse(trip.currencies), timeChanges: [], me: person.id, signedIn: !!person.account_id && on.account?.id === person.account_id,
    people: [person, ...on.people.filter((p) => p.planner || named.has(p.id)), ...on.off.filter((p) => p.id !== person.id && named.has(p.id))].map(one),
    dates: { asking: false, answerBy: null, choices: [], notes: [] }, notes: "", stays: [], items: [], draftDays: 0, planned: [], questions: [], travel: [], cars: [], packing: [], souvenirs: [], costs: [],
    notComing: { lines, owes },
  };
}
