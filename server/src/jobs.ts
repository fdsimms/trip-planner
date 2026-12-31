// What somebody has to do for the others (shared/jobs.ts), and saying they can't, for a job and for something to book.
import { type DB, newId } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, clock, day, text, yes } from "./check.ts";
import { itemIn, type Me, personIn, planning } from "./trips.ts";
import { isAsked } from "../../shared/asked.ts";
import { mayChangeJob, mayCheckJob } from "../../shared/jobs.ts";
import { isIdea, isSkipped } from "../../shared/rules.ts";
import type { Job } from "../../shared/types.ts";

const MOST = 500;
interface Row { id: string; title: string; day: string | null; at: string | null; note: string; who: string | null; done: number; added_by: string | null; given_by: string | null; given_at: string | null; seen: number; left_by: string | null; cant: string | null }
const rowsOf = (db: DB, tripId: string) => db.prepare("SELECT * FROM jobs WHERE trip_id = ? ORDER BY rowid").all(tripId) as unknown as Row[];

/** Everything about them, for comparing the trip before and after a change. */
export const allJobs = (db: DB, tripId: string): Job[] => rowsOf(db, tripId).map((r) => ({
  id: r.id, title: r.title, day: r.day, at: r.at, note: r.note, who: r.who, done: !!r.done, addedBy: r.added_by, given: r.given_at ? { by: r.given_by, at: r.given_at } : null, leftBy: r.left_by, seen: !!r.seen, cant: r.cant ? JSON.parse(r.cant) : null,
}));
/** The jobs are everyone's to see. Whether somebody has seen theirs, and why they can't, isn't. */
export const jobsFor = (db: DB, on: Me): Job[] => allJobs(db, on.trip.id).map(({ seen, cant, ...j }) => ({ ...j, ...(on.me.planner || j.who === on.me.id ? { seen } : {}), ...(on.me.planner ? { cant } : {}) }));

/** What can be typed about one, checked. */
function checked(b: Body) {
  const on = day(b.day, "The day"), at = clock(b.at, "The time");
  if (at && !on) throw new HttpError(400, "A time needs a day. Pick the day too.");
  return [text(b.title, "What needs doing", 100, true), on, at, text(b.note, "The note", 600)] as const;
}

/** A device names what it adds, so sending the same thing twice on a bad signal adds it once, and answers null. */
export function addJob(db: DB, on: Me, b: Body, at: string): string | null {
  const id = typeof b.id === "string" && /^[\w-]{12}$/.test(b.id) ? b.id : newId();
  if (db.prepare("SELECT 1 FROM jobs WHERE id = ?").get(id)) return null;
  if ((db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE trip_id = ?").get(on.trip.id) as { n: number }).n >= MOST) throw new HttpError(400, `A trip can have up to ${MOST} jobs. Take some off first.`);
  db.prepare("INSERT INTO jobs (id, trip_id, title, day, at, note, added_by) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, on.trip.id, ...checked(b), on.me.id);
  if (b.who != null) give(db, on, jobIn(db, on, id), b, at);
  return id;
}

const jobIn = (db: DB, on: Me, id: string): Job => {
  const j = allJobs(db, on.trip.id).find((x) => x.id === id);
  if (!j) throw new HttpError(404, "That job isn't on the list anymore.");
  return j;
};
const nameIn = (on: Me, id: string) => on.people.find((p) => p.id === id)?.name ?? "Someone";

/** Changes only what's sent: what it is and when, and `who` is doing it (null for nobody). */
export function changeJob(db: DB, on: Me, id: string, b: Body, at: string) {
  const j = jobIn(db, on, id);
  if (["title", "day", "at", "note"].some((k) => k in b)) {
    if (!mayChangeJob(j, on.me.id, on.me.planner)) throw new HttpError(403, "Only whoever added this job, or someone planning the trip, can change it.");
    // A day that's taken out takes its time along.
    const now: Body = { ...j, ...("day" in b && b.day == null ? { at: null } : {}), ...b };
    db.prepare("UPDATE jobs SET title = ?, day = ?, at = ?, note = ? WHERE id = ?").run(...checked(now), id);
  }
  if ("who" in b) give(db, on, j, b, at);
}

/** Why someone can't, when they're the one saying it. A planner taking their own name off something has nobody to tell, unless they say so. */
const cantOf = (on: Me, b: Body): string | null => (!on.me.planner || "cant" in b ? JSON.stringify({ personId: on.me.id, note: text(b.cant, "Your reason", 200) }) : null);

function give(db: DB, on: Me, j: Job, b: Body, at: string) {
  const me = on.me.id, to = b.who == null ? null : personIn(on, String(b.who)).id;
  if (to === j.who) return;
  if (j.done) throw new HttpError(409, "Somebody has done that already.");
  if (!on.me.planner && to && to !== me) throw new HttpError(403, "Only someone planning the trip can give a job to somebody else.");
  if (!on.me.planner && j.who && j.who !== me) throw new HttpError(409, `${nameIn(on, j.who)} is already doing that.`);
  const given = !!to && to !== me;
  db.prepare("UPDATE jobs SET who = ?, given_by = ?, given_at = ?, seen = ?, cant = ?, left_by = CASE WHEN ? THEN NULL ELSE left_by END WHERE id = ?")
    .run(to, given ? me : null, given ? at : null, given ? 0 : 1, !to && j.who === me ? cantOf(on, b) : null, to ? 1 : 0, j.id);
}

export function doJob(db: DB, on: Me, id: string, b: Body) {
  const j = jobIn(db, on, id);
  if (!mayCheckJob(j, on.me.id, on.me.planner)) throw new HttpError(403, j.who ? `Only ${nameIn(on, j.who)}, or someone planning the trip, can check that off.` : "Say you'll do it first. Then you can check it off.");
  db.prepare("UPDATE jobs SET done = ? WHERE id = ?").run(yes(b.done) ? 1 : 0, id);
}
export function removeJob(db: DB, on: Me, id: string) {
  if (!mayChangeJob(jobIn(db, on, id), on.me.id, on.me.planner)) throw new HttpError(403, "Only whoever added this job, or someone planning the trip, can take it off.");
  db.prepare("DELETE FROM jobs WHERE id = ?").run(id);
}

/** Someone has been shown what they were given, jobs and things to book, so it isn't new to them, and whoever gave it can tell. */
export function sawJobs(db: DB, on: Me, b: Body, at: string) {
  const news = db.prepare("INSERT INTO news_seen (person_id, thing_id, at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET at = MAX(at, excluded.at)");
  for (const id of (Array.isArray(b.ids) ? b.ids.slice(0, MOST) : []).map(String)) {
    const mine = [db.prepare("UPDATE jobs SET seen = 1 WHERE id = ? AND trip_id = ? AND who = ?"), db.prepare("UPDATE items SET booker_seen = 1 WHERE id = ? AND trip_id = ? AND booker = ?")].some((s) => s.run(id, on.trip.id, on.me.id).changes);
    if (mine) news.run(on.me.id, id, at);
  }
}

// ---- Booking something ----

const toBookIn = (db: DB, on: Me, id: string) => ({ ...itemIn(db, on, id), ...(db.prepare("SELECT book, booker FROM items WHERE id = ?").get(id) as { book: number; booker: string | null }) });

/** Who's going to book something, or nobody (null). A planner says, and it can be anyone but a child (the owner's choice, 31 December 2026, over only
 *  planners). Whoever is down for it can say they can't. */
export function setBooker(db: DB, on: Me, id: string, b: Body) {
  const item = toBookIn(db, on, id), who = b.person == null ? null : personIn(on, String(b.person)), own = !who && item.booker === on.me.id;
  if (!own) planning(on);
  if ((who?.id ?? null) === item.booker) return;
  if (who && !isAsked(who)) throw new HttpError(400, `${who.name} is a child, so somebody else has to book it.`);
  if (who && !item.book) throw new HttpError(409, "That doesn't need booking anymore.");
  if (who && !isIdea(item) && isSkipped(item)) throw new HttpError(409, "That's marked as skipped, so it doesn't need booking.");
  db.prepare("UPDATE items SET booker = ?, booker_seen = ?, cant = ? WHERE id = ?").run(who?.id ?? null, who && who.id !== on.me.id ? 0 : 1, own ? cantOf(on, b) : null, id);
}

/** It's booked, said by whoever was going to or by a planner. */
export function sayBooked(db: DB, on: Me, id: string, b: Body) {
  const item = toBookIn(db, on, id), code = text(b.confirmation, "The confirmation number", 60);
  if (!item.book) throw new HttpError(409, "That's booked already.");
  if (item.booker !== on.me.id) planning(on);
  db.prepare("UPDATE items SET book = 0, book_by = NULL, booker = NULL, cant = NULL, confirmation = CASE WHEN ?1 = '' THEN confirmation ELSE ?1 END WHERE id = ?2").run(code, id);
}
