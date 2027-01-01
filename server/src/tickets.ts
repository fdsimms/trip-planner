import { type DB, newId } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, text } from "./check.ts";
import { itemIn, type Me, personIn } from "./trips.ts";
import { pictureType, stayIn } from "./stays.ts";
import { canKeep, MAX_TICKET, mayChange, mayOpen, sizeText } from "../../shared/tickets.ts";
import type { Ticket } from "../../shared/types.ts";

// Tickets and PDFs, each on one thing on the plan or one place to stay. Who can open one is `mayOpen` (shared/tickets.ts). Claude is told what one is
// called and never given the file, and a calendar link has nothing about them: a boarding pass gets somebody on a plane.

const MOST = 100;
export const TOO_BIG = `That file is too big. The most is ${sizeText(MAX_TICKET)}.`;
const COLUMNS = "id, item_id AS itemId, stay_id AS stayId, title, person_id AS personId, added_by AS addedBy, type, name, LENGTH(bytes) AS size";

/** All of a trip's, whoever is asking. */
export const allTickets = (db: DB, tripId: string): Ticket[] => (db.prepare(`SELECT ${COLUMNS} FROM tickets WHERE trip_id = ? ORDER BY rowid`).all(tripId) as unknown as Ticket[]).map((t) => ({ ...t }));
/** The ones this person can open. A place that only planners see has its tickets hidden with it. */
export function ticketsOf(db: DB, on: Me, shownStays: ReadonlySet<string>): Ticket[] {
  return allTickets(db, on.trip.id).filter((t) => mayOpen(t, on.me) && (!t.stayId || shownStays.has(t.stayId)));
}

function ticketIn(db: DB, on: Me, id: string): Ticket {
  const t = allTickets(db, on.trip.id).find((x) => x.id === id);
  if (!t || !mayOpen(t, on.me) || (t.stayId && !on.me.planner && !stayIn(db, on.trip.id, t.stayId).facts.shown)) throw new HttpError(404, "That ticket isn't here anymore.");
  return t;
}
function changing(db: DB, on: Me, id: string): Ticket {
  const t = ticketIn(db, on, id);
  if (!mayChange(t, on.me)) throw new HttpError(403, "Only a planner or whoever added this can change it.");
  return t;
}

/** What a file is, by what's in it and not by what it's called. */
export const typeOf = (b: Buffer): string | null => (b.subarray(0, 1024).includes("%PDF-") ? "application/pdf" : pictureType(b));

const nameFor = (title: unknown, whose: string | null) => text(title, "What it is", 60) || (whose ? `${whose}'s ticket` : "Ticket");

/** Where a new one goes: `item` or `stay` is what it's for, and `person` is who. Left out, it's for everyone. */
export function addTicket(db: DB, on: Me, b: Body, file: { name: string; bytes: Buffer }): string {
  const item = b.item ? itemIn(db, on, String(b.item)) : null, stay = item ? null : stayIn(db, on.trip.id, String(b.stay ?? ""));
  if (stay && !stay.facts.shown && !on.me.planner) throw new HttpError(404, "That place isn't here anymore.");
  const whose = b.person ? personIn(on, String(b.person)) : null;
  if (!file.bytes.length) throw new HttpError(400, "Pick a PDF or a picture first.");
  if (file.bytes.length > MAX_TICKET) throw new HttpError(413, TOO_BIG);
  const type = typeOf(file.bytes);
  if (!type) throw new HttpError(400, "That isn't a PDF or a picture this app can show. Try a PDF, a JPEG or a PNG.");
  return put(db, on, { item: item?.id ?? null, stay: stay?.id ?? null, person: whose?.id ?? null, title: nameFor(b.title, whose?.name ?? null) }, { ...file, type });
}
function put(db: DB, on: Me, t: { item: string | null; stay: string | null; person: string | null; title: string }, file: { name: string; type: string; bytes: Uint8Array }): string {
  if ((db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE trip_id = ?").get(on.trip.id) as { n: number }).n >= MOST) throw new HttpError(400, `A trip can have ${MOST} tickets and PDFs. Take one off first.`);
  const id = newId();
  db.prepare("INSERT INTO tickets (id, trip_id, item_id, stay_id, person_id, added_by, title, name, type, bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, on.trip.id, t.item, t.stay, t.person, on.me.id, t.title, file.name.trim().slice(0, 120) || "Ticket", file.type, file.bytes);
  return id;
}

/** What it's called, and who it's for. `person` null is everyone. */
export function changeTicket(db: DB, on: Me, id: string, b: Body) {
  const t = changing(db, on, id);
  // Somebody who isn't coming anymore can still be who it's for.
  const whose = "person" in b ? (b.person ? (on.off.find((p) => p.id === b.person && p.id === t.personId) ?? personIn(on, String(b.person))) : null) : undefined;
  const now = whose === undefined ? t.personId : (whose?.id ?? null);
  const name = [...on.people, ...on.off].find((p) => p.id === now)?.name ?? null;
  db.prepare("UPDATE tickets SET title = ?, person_id = ? WHERE id = ?").run("title" in b ? nameFor(b.title, name) : t.title, now, id);
}
export function removeTicket(db: DB, on: Me, id: string) {
  changing(db, on, id);
  db.prepare("DELETE FROM tickets WHERE id = ?").run(id);
}
/** The file itself. */
export function ticketFile(db: DB, on: Me, id: string): { name: string; type: string; bytes: Uint8Array } {
  const t = ticketIn(db, on, id);
  const { bytes } = db.prepare("SELECT bytes FROM tickets WHERE id = ?").get(id) as { bytes: Uint8Array };
  return { name: t.name, type: t.type, bytes };
}

/** Keeps files that came in an email with what was added from it, before the email goes (inbox.ts). */
export function keepFiles(db: DB, on: Me, sentId: string, files: string[], onto: { item?: string; stay?: string }, person: string | null) {
  const all = db.prepare("SELECT f.id, f.name, f.type, f.bytes FROM sent_files f JOIN sent s ON s.id = f.sent_id WHERE f.sent_id = ? AND s.trip_id = ? ORDER BY f.rowid").all(sentId, on.trip.id) as { id: string; name: string; type: string; bytes: Uint8Array }[];
  for (const f of all.filter((x) => files.includes(x.id) && canKeep(x.type)))
    put(db, on, { item: onto.item ?? null, stay: onto.stay ?? null, person, title: titleFrom(f.name) }, f);
}
/** "boarding-pass_ruth.pdf" is "boarding pass ruth". */
const titleFrom = (file: string) => file.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 60) || "Ticket";
