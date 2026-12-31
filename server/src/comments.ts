import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, text } from "./check.ts";
import { ownStanding, staysHere } from "../../shared/rules.ts";
import { isAsked } from "../../shared/asked.ts";
import type { Stay, Talk } from "../../shared/types.ts";
import type { Me, PersonRow } from "./trips.ts";

/** What people said about a place to stay, or about something on the plan or in Ideas. */
export interface Thing { stayId?: string; itemId?: string }
interface Row { seq: number; id: string; thing: string; person_id: string; body: string; at: string }

/**
 * Whether someone may read and add to what's said about a place. Whoever stays there answers about all of it first,
 * so nobody else's opinion is in their head while they look (the owner's choice, 29 December 2026: one conversation a
 * place, over one for each part). A place only planners see has none, since it would all show once everyone could.
 */
export const mayTalk = (stay: Pick<Stay, "answers" | "petPeople" | "who" | "shown" | "checkIn" | "checkOut">, person: PersonRow): boolean =>
  stay.shown && (!staysHere(stay, person) || !isAsked(person) || !ownStanding(stay, person).left.length);

/** What one person is sent about each thing on a trip. `open` is false while they aren't to read it, and they get the count alone. */
export function talkOf(db: DB, on: Me): (thing: string, open: boolean) => Talk {
  const rows = db.prepare("SELECT seq, id, COALESCE(stay_id, item_id) AS thing, person_id, body, at FROM comments WHERE trip_id = ? ORDER BY seq").all(on.trip.id) as unknown as Row[];
  const seen = new Map((db.prepare("SELECT thing_id, seq FROM comment_seen WHERE person_id = ?").all(on.me.id) as { thing_id: string; seq: number }[]).map((s) => [s.thing_id, s.seq]));
  return (thing, open) => {
    const here = rows.filter((r) => r.thing === thing);
    return {
      count: here.length,
      comments: open ? here.map((r) => ({ id: r.id, personId: r.person_id, text: r.body, at: r.at })) : null,
      unread: open ? here.filter((r) => r.person_id !== on.me.id && r.seq > (seen.get(thing) ?? 0)).map((r) => r.person_id) : [],
    };
  };
}

export function addComment(db: DB, on: Me, thing: Thing, b: Body, at: string): string {
  const column = thing.stayId ? "stay_id" : "item_id", id = thing.stayId ?? thing.itemId!;
  const n = (db.prepare(`SELECT COUNT(*) AS n FROM comments WHERE ${column} = ?`).get(id) as { n: number }).n;
  if (n >= 200) throw new HttpError(400, "There are too many comments here to add another.");
  const made = newId();
  db.prepare(`INSERT INTO comments (id, trip_id, ${column}, person_id, body, at) VALUES (?, ?, ?, ?, ?, ?)`).run(made, on.trip.id, id, on.me.id, text(b.text, "Your comment", 600, true), at);
  return made;
}

/** Your own, or anyone's for a planner. */
export function removeComment(db: DB, on: Me, id: string, mayRead: (stayId: string) => boolean) {
  const c = db.prepare("SELECT person_id, stay_id FROM comments WHERE id = ? AND trip_id = ?").get(id, on.trip.id) as { person_id: string; stay_id: string | null } | undefined;
  // One they can't read is the same as one that isn't there.
  if (!c || (c.stay_id && c.person_id !== on.me.id && !mayRead(c.stay_id))) throw new HttpError(404, "That comment isn't here anymore.");
  if (c.person_id !== on.me.id && !on.me.planner) throw new HttpError(403, "Only the person who wrote that can delete it.");
  db.prepare("DELETE FROM comments WHERE id = ?").run(id);
}

/** They've been shown everything about one thing up to this comment. */
export function sawComments(db: DB, on: Me, b: Body) {
  tx(db, () => {
    const c = db.prepare("SELECT seq, COALESCE(stay_id, item_id) AS thing FROM comments WHERE id = ? AND trip_id = ?").get(String(b.upTo ?? ""), on.trip.id) as { seq: number; thing: string } | undefined;
    // Deleted since it was shown. The next look sends a newer one.
    if (c) db.prepare("INSERT INTO comment_seen (person_id, thing_id, seq) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET seq = MAX(seq, excluded.seq)").run(on.me.id, c.thing, c.seq);
  });
}
