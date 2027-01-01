import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, day, notPast, oneOf, text } from "./check.ts";
import { addDays } from "../../shared/dates.ts";
import { movedTo } from "../../shared/moving.ts";
import { itemsOf, type Me } from "./trips.ts";
import { allJobs } from "./jobs.ts";
import { dayNotesOf, stopsOf } from "./stops.ts";
import { allTickets } from "./tickets.ts";
import { answeringFor, theyAnswered } from "./answering.ts";
import type { DateAnswer, TripView } from "../../shared/types.ts";
import { MOST_CHOICES, tooLong } from "../../shared/when.ts";

// Agreeing on when to go. app.ts checks who's planning before anything here but `answerDates`.

/** A first and last day, both needed. */
export function span(b: Body): [string, string] {
  const from = day(b.startsOn, "The first day");
  const to = day(b.endsOn, "The last day");
  if (!from || !to) throw new HttpError(400, "Pick the first and last day.");
  if (to < from) throw new HttpError(400, "The last day has to be after the first.");
  if (tooLong({ from, to })) throw new HttpError(400, "A trip can be up to 90 days.");
  return [from, to];
}
/** Moves what's on the plan to the same day of the trip, for when it starts on `from`. Before `setDates`, which takes care of what's past the last day. */
export function movePlan(db: DB, on: Me, from: string, /** Somebody is setting when the clock changes at the same time, on the new days. */ zonesSaid = false) {
  const id = on.trip.id;
  const m = movedTo({ startsOn: on.trip.starts_on || null, endsOn: on.trip.ends_on || null, items: itemsOf(db, id), stops: stopsOf(db, id), dayNotes: dayNotesOf(db, id), jobs: allJobs(db, id), people: [...on.people, ...on.off], timeChanges: JSON.parse(on.trip.time_changes), tickets: allTickets(db, id) }, from);
  if (!m) return;
  for (const i of m.items) db.prepare("UPDATE items SET day = ?, last_day = ? WHERE id = ?").run(i.day, i.lastDay ?? null, i.id);
  for (const s of m.stops) db.prepare("UPDATE stops SET first_day = ?, last_day = ? WHERE id = ?").run(s.firstDay, s.lastDay, s.id);
  for (const j of m.jobs) db.prepare("UPDATE jobs SET day = ? WHERE id = ?").run(j.day, j.id);
  for (const p of m.people) db.prepare("UPDATE people SET arrives = ?, leaves = ? WHERE id = ?").run(p.arrives, p.leaves, p.id);
  db.prepare("DELETE FROM day_notes WHERE trip_id = ? AND day BETWEEN ? AND ?").run(id, on.trip.starts_on, on.trip.ends_on);
  for (const [day, note] of Object.entries(m.notes)) db.prepare("INSERT INTO day_notes (trip_id, day, note) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET note = excluded.note").run(id, day, note);
  if (!zonesSaid) db.prepare("UPDATE trips SET time_changes = ? WHERE id = ?").run(JSON.stringify(m.changes), id);
}
/** The trip is on these days now, and nobody is being asked anymore. */
export function setDates(db: DB, tripId: string, from: string, to: string): number {
  // The draft's days become real ones: Day 1 is the first. What doesn't fit is an idea again.
  const drafted = db.prepare("SELECT id, draft_day FROM items WHERE trip_id = ? AND draft_day IS NOT NULL").all(tripId) as { id: string; draft_day: number }[];
  let left = 0;
  for (const i of drafted) {
    const day = addDays(from, i.draft_day - 1);
    if (day > to) left++;
    db.prepare("UPDATE items SET day = ?, draft_day = NULL WHERE id = ?").run(day > to ? null : day, i.id);
  }
  db.prepare("UPDATE trips SET draft_days = 0 WHERE id = ?").run(tripId);
  db.prepare("UPDATE trips SET starts_on = ?, ends_on = ?, asking = 0 WHERE id = ?").run(from, to, tripId);
  // Someone's own first or last day that isn't part of the new dates no longer means anything.
  db.prepare("UPDATE people SET arrives = CASE WHEN arrives > ? AND arrives <= ? THEN arrives END, leaves = CASE WHEN leaves >= ? AND leaves < ? THEN leaves END WHERE trip_id = ?").run(from, to, from, to, tripId);
  // A plan on a day that isn't part of the trip anymore would be on no screen, so it's an idea again. It keeps its times,
  // for when it's put on a day again. Says how many went.
  // Something that ran several days still does, as far as the trip goes.
  db.prepare("UPDATE items SET last_day = ? WHERE trip_id = ? AND last_day > ?").run(to, tripId, to);
  db.prepare("UPDATE items SET last_day = NULL WHERE trip_id = ? AND last_day IS NOT NULL AND (day IS NULL OR day < ? OR last_day <= day)").run(tripId, from);
  return left + Number(db.prepare("UPDATE items SET day = NULL WHERE trip_id = ? AND day IS NOT NULL AND (day < ? OR day > ?)").run(tripId, from, to).changes);
}

export function datesOf(db: DB, { trip, people }: Me): TripView["dates"] {
  const said = (db.prepare("SELECT a.* FROM date_answers a JOIN date_choices c ON c.id = a.choice_id WHERE c.trip_id = ? ORDER BY a.rowid").all(trip.id) as { choice_id: string; person_id: string; answer: DateAnswer; by: string | null }[]).filter((a) => people.some((p) => p.id === a.person_id));
  const rows = db.prepare("SELECT id, starts_on, ends_on FROM date_choices WHERE trip_id = ? ORDER BY starts_on, ends_on").all(trip.id) as { id: string; starts_on: string; ends_on: string }[];
  return {
    asking: !!trip.asking, answerBy: trip.dates_by,
    choices: rows.map((c) => ({ id: c.id, from: c.starts_on, to: c.ends_on, answers: said.filter((a) => a.choice_id === c.id).map((a) => ({ personId: a.person_id, answer: a.answer, by: a.by })) })),
    notes: people.filter((p) => p.dates_note).map((p) => ({ personId: p.id, text: p.dates_note })),
  };
}

/** Adds what isn't there yet, and starts asking. */
export function addDates(db: DB, on: Me, b: Body, at: string): string[] {
  const wanted = (Array.isArray(b.choices) ? b.choices : []).map((c) => span({ startsOn: (c as Body | null)?.from, endsOn: (c as Body | null)?.to }));
  if (!wanted.length) throw new HttpError(400, "Pick at least one set of dates.");
  const here = datesOf(db, on).choices;
  const fresh = wanted.filter(([f, t], i) => !here.some((c) => c.from === f && c.to === t) && wanted.findIndex(([x, y]) => x === f && y === t) === i);
  if (!fresh.length) throw new HttpError(409, "Those dates are already on the list.");
  if (here.length + fresh.length > MOST_CHOICES) throw new HttpError(400, `You can ask about up to ${MOST_CHOICES} dates at once. Take some off first.`);
  for (const [f] of fresh) notPast(f, at, "The first day");
  // Left out, the day to answer by stays as it was. Empty clears it.
  const by = "answerBy" in b ? day(b.answerBy, "The day to answer by") : on.trip.dates_by;
  if (by !== on.trip.dates_by) notPast(by, at, "The day to answer by");
  return tx(db, () => {
    const ids = fresh.map(([f, t]) => {
      const id = newId();
      db.prepare("INSERT INTO date_choices (id, trip_id, starts_on, ends_on) VALUES (?, ?, ?, ?)").run(id, on.trip.id, f, t);
      return id;
    });
    db.prepare("UPDATE trips SET asking = 1, dates_by = ? WHERE id = ?").run(by, on.trip.id);
    return ids;
  });
}
const choiceIn = (db: DB, on: Me, id: string) => {
  const c = db.prepare("SELECT id, starts_on, ends_on FROM date_choices WHERE id = ? AND trip_id = ?").get(id, on.trip.id) as { id: string; starts_on: string; ends_on: string } | undefined;
  if (!c) throw new HttpError(404, "Those dates aren't on the list anymore.");
  return c;
};
export function removeDates(db: DB, on: Me, id: string) {
  choiceIn(db, on, id);
  db.prepare("DELETE FROM date_choices WHERE id = ?").run(id);
}
/** Your own answers, or someone's a planner asked. Any number at once, so "the others all work" is one change. */
export function answerDates(db: DB, on: Me, b: Body, at: string) {
  if (!on.trip.asking) throw new HttpError(409, "The dates have been picked.");
  const given = Object.entries(b.answers && typeof b.answers === "object" ? (b.answers as Body) : {}).map(([id, a]) => [choiceIn(db, on, id).id, oneOf(a, ["works", "maybe", "no"], "Your answer")] as const);
  const whose = answeringFor(db, on, b);
  // The note is in their own words, with their name on it.
  if (whose.by && "note" in b) throw new HttpError(403, `Only ${whose.person.name} can write that note.`);
  tx(db, () => {
    for (const [id, a] of given) {
      const saved = db.prepare("INSERT INTO date_answers (choice_id, person_id, answer, at, by) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET at = CASE WHEN answer = excluded.answer AND by IS excluded.by THEN at ELSE excluded.at END, answer = excluded.answer, by = excluded.by WHERE excluded.by IS NULL OR date_answers.by IS NOT NULL").run(id, whose.person.id, a, at, whose.by);
      if (!saved.changes) throw theyAnswered(whose);
    }
    if ("note" in b) db.prepare("UPDATE people SET dates_note = ? WHERE id = ?").run(text(b.note, "Your note", 300), on.me.id);
  });
}
export function pickDates(db: DB, on: Me, id: string, /** Whether the plan moves with it. */ moves: boolean): number {
  const c = choiceIn(db, on, id);
  return tx(db, () => { if (moves) movePlan(db, on, c.starts_on); return setDates(db, on.trip.id, c.starts_on, c.ends_on); });
}
/** Everyone's answers are kept, so only what changed has to be said again. */
export const askAgain = (db: DB, on: Me) => void db.prepare("UPDATE trips SET asking = 1 WHERE id = ?").run(on.trip.id);
