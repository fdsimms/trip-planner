// Sending things in by email. Each person has an address of their own on each trip, so forwarding works from any account,
// and so does a mail rule that forwards by itself, where the sender shows as the airline. What arrives waits for a planner:
// nothing gets onto the trip unseen. Only that person and the planners see what they sent (server/test/inbox.test.ts).
// What's shared from an iPhone (sharing.ts) is taken in here as well.
// The owner's choice, 29 December 2026: a planner says yes before anything is added (over adding it straight away with an
// undo), and everyone has a secret address of their own (over one shared address that knows people by their email).
import { randomInt } from "node:crypto";
import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Me } from "./trips.ts";
import { isDay } from "../../shared/dates.ts";
import { mapNumber } from "../../shared/calling.ts";
import { CURRENCIES, ITEM_KINDS, KINDS, type StayFacts } from "../../shared/types.ts";
import { isTravel, MOST_DAYS_LATER } from "../../shared/flights.ts";
import type { Draft, SentIn } from "../../shared/sent.ts";
import type { Mail } from "./mail.ts";
import { sentInMail } from "./mail.ts";
import { keepFiles } from "./tickets.ts";

/** An email as the server gets it (resendInbox.ts). */
export interface Email {
  id: string;
  /** Every address it was delivered or written to. */
  to: string[];
  from: string;
  subject: string;
  text: string;
  /** A mail rule sent it on, so `from` isn't the person. */
  forwardedByRule: boolean;
  files: { name: string; type: string; bytes: Uint8Array }[];
}

/** What the reader is told about the trip, so it can work out a year and who's meant. */
export interface About { title: string; startsOn: string | null; endsOn: string | null; people: string[]; sender: string }

/** What a reader makes of an email, before it's checked. `people` are names. */
export interface Read {
  plan: { kind: string; title: string; day: string | null; starts: string | null; ends: string | null; from?: string | null; to?: string | null; airline?: string | null; flightNumber?: string | null; landsDaysLater?: number | null; lastDay?: string | null; where: string | null; note: string | null; link: string | null; confirmation: string | null; phone?: string | null; people: string[] }[];
  places: { title: string; kind?: StayFacts["kind"] | null; town: string | null; address: string | null; link: string | null; bookedOn: string | null; firstNight: string | null; leaveDay: string | null; total: number | null; currency: string | null; confirmation: string | null; phone?: string | null; lastFreeCancel: string | null; arrival: string | null; doorCode: string | null; isBooked: boolean }[];
}

export interface Inbox {
  /** What comes after the @. */
  domain: string;
  /** Resend's webhook signing secret. */
  secret: string;
  fetch: (emailId: string) => Promise<Email>;
  /** Without one, everything arrives for a planner to read for themselves. */
  read?: (email: Email, about: About) => Promise<Read>;
}

export const MAX_TEXT = 20_000, MAX_FILE = 4 * 1024 * 1024, MAX_FILES = 3;
/** Each reading costs money, so past either of these in a day they arrive unread: one person's, and the whole app's. */
export const READS_A_DAY = 30, ALL_READS_A_DAY = 50;
/** After this long, something still unread isn't going to be. */
const READING_MS = 5 * 60_000;
const FILE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "application/pdf"];

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
/** A name as it can go in an address: cut between words where it's long, and empty when none of it can. */
function inAddress(s: string, max: number) {
  const all = s.normalize("NFD").replace(/\p{M}|['’]/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const cut = all.slice(0, max);
  return all.length > max && all[max] !== "-" && cut.includes("-") ? cut.slice(0, cut.lastIndexOf("-")) : cut.replace(/-$/, "");
}

/**
 * Their own address, made the first time it's asked for. It starts with the trip's name, so someone on two trips can tell
 * their addresses apart, and stays as it is when the trip is renamed. A new link drops it (trips.ts, freshLink).
 */
export function addressOf(db: DB, on: Me, domain: string): string {
  let local = (db.prepare("SELECT inbox FROM people WHERE id = ?").get(on.me.id) as { inbox: string | null }).inbox;
  if (!local) {
    const secret = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
    // Under 64 characters, the most an address can have before the @.
    local = [inAddress(on.trip.title, 30), inAddress(on.me.name, 16), secret].filter(Boolean).join("-");
    db.prepare("UPDATE people SET inbox = ? WHERE id = ?").run(local, on.me.id);
  }
  return `${local}@${domain}`;
}

const words = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const dayOr = (v: unknown) => (isDay(v) ? v : null);
const timeOr = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const webOr = (v: unknown) => (typeof v === "string" && /^https?:\/\/\S+\.\S+$/i.test(v.trim()) ? v.trim().slice(0, 1000) : "");

/** What was read, held to what the trip can take. An email is written by a stranger, and so is anything read out of it. */
export function draftsFrom(read: Read, people: { id: string; name: string }[]): Draft[] {
  const plan = read.plan.slice(0, 12).flatMap((p): Draft[] => {
    const title = words(p.title, 100);
    if (!title) return [];
    const at = timeOr(p.starts);
    const kind = ITEM_KINDS.find((k) => k === p.kind) ?? "other";
    const later = p.landsDaysLater;
    const flight = !isTravel(kind) ? {} : { from: words(p.from, 60), to: words(p.to, 60), airline: words(p.airline, 60), flightNumber: words(p.flightNumber, 20),
      daysLater: typeof later === "number" && Number.isInteger(later) && later >= 0 && later <= MOST_DAYS_LATER ? later : null };
    const day = dayOr(p.day), last = dayOr(p.lastDay);
    const lastDay = !isTravel(kind) && day && last && last > day ? last : null;
    return [{ id: newId(), what: "plan", ...flight, ...(lastDay ? { lastDay } : {}), kind, title, day, at, until: at ? timeOr(p.ends) : null,
      place: words(p.where, 200), note: words(p.note, 600), url: webOr(p.link), confirmation: words(p.confirmation, 60), phone: mapNumber(p.phone),
      people: people.filter((x) => p.people.some((n) => n.trim().toLowerCase() === x.name.toLowerCase())).map((x) => x.id) }];
  });
  const places = read.places.slice(0, 4).map((s): Draft => {
    const checkIn = dayOr(s.firstNight), out = dayOr(s.leaveDay);
    return { id: newId(), what: "stay", title: words(s.title, 80), ...(s.kind && s.kind !== "unknown" && KINDS.includes(s.kind) ? { kind: s.kind } : {}), town: words(s.town, 80), address: words(s.address, 200), url: webOr(s.link), via: words(s.bookedOn, 40),
      checkIn, checkOut: out && (!checkIn || out > checkIn) ? out : null,
      totalCents: typeof s.total === "number" && s.total > 0 && s.total <= 1_000_000 ? Math.round(s.total * 100) : null,
      currency: CURRENCIES.find((c) => c === s.currency) ?? null,
      confirmation: words(s.confirmation, 60), phone: mapNumber(s.phone), cancelBy: dayOr(s.lastFreeCancel), arriveNote: words(s.arrival, 600), doorCode: words(s.doorCode, 40), booked: s.isBooked === true };
  });
  return [...places, ...plan];
}

interface Who { id: string; trip_id: string; name: string; email: string | null }

/**
 * Takes in one email. It's saved before anything is read from it, so nothing is lost if reading fails, and `reading`
 * finishes on its own. An email to nobody here is ignored.
 */
export async function receive(db: DB, inbox: Inbox, emailId: string, o: { url: string; now: Date; send: (mail: Mail) => Promise<unknown> }): Promise<{ reading: Promise<void> }> {
  const email = await inbox.fetch(emailId);
  const locals = [...new Set(email.to.map((a) => a.toLowerCase().match(/([^\s<>"]+)@([^\s<>"]+)/)).filter((m) => m && m[2] === inbox.domain.toLowerCase()).map((m) => m![1]))];
  const found = locals.flatMap((local) => db.prepare("SELECT p.id, p.trip_id, p.name, a.email FROM people p LEFT JOIN accounts a ON a.id = p.account_id WHERE (p.inbox = ? OR p.inbox_was = ?) AND p.off_at IS NULL").all(local, local) as unknown as Who[]);
  return { reading: Promise.all(found.map((who) => takeIn(db, inbox, email, who, { ...o, read: true }))).then(() => {}) };
}

interface How { url: string; now: Date; /** Null when nobody has to be told that it arrived. */ send: ((mail: Mail) => Promise<unknown>) | null; /** Whether there's anything in it to read. */ read: boolean }
/** Saves one thing for one person, right away, and then reads it. The same one again is ignored. */
export function takeIn(db: DB, inbox: Inbox, email: Email, who: Who, o: How): Promise<void> {
  const since = new Date(o.now.getTime() - 86_400_000).toISOString();
  const lately = db.prepare("SELECT COUNT(*) AS everyone, COALESCE(SUM(person_id = ?), 0) AS theirs FROM sent WHERE asked = 1 AND at > ?").get(who.id, since) as { everyone: number; theirs: number };
  const mayRead = o.read && !!inbox.read && lately.theirs < READS_A_DAY && lately.everyone < ALL_READS_A_DAY;
  const id = newId();
  const files = email.files.filter((f) => FILE_TYPES.includes(f.type) && f.bytes.length <= MAX_FILE).slice(0, MAX_FILES);
  const added = tx(db, () => {
    const r = db.prepare("INSERT OR IGNORE INTO sent (id, trip_id, person_id, email_id, at, subject, body) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, who.trip_id, who.id, email.id, o.now.toISOString(), words(email.subject, 200), email.text.trim().slice(0, MAX_TEXT));
    if (r.changes) for (const f of files) db.prepare("INSERT INTO sent_files (id, sent_id, name, type, bytes) VALUES (?, ?, ?, ?, ?)").run(newId(), id, words(f.name, 120) || "Attachment", f.type, f.bytes);
    if (r.changes && mayRead) db.prepare("UPDATE sent SET asked = 1 WHERE id = ?").run(id);
    return !!r.changes;
  });
  return added ? readOne(db, inbox, email, who, id, mayRead, o) : Promise.resolve();
}

async function readOne(db: DB, inbox: Inbox, email: Email, who: Who, id: string, mayRead: boolean, o: How) {
  const trip = db.prepare("SELECT title, NULLIF(starts_on, '') AS startsOn, NULLIF(ends_on, '') AS endsOn FROM trips WHERE id = ?").get(who.trip_id) as { title: string; startsOn: string | null; endsOn: string | null };
  const people = db.prepare("SELECT id, name, planner FROM people WHERE trip_id = ? AND off_at IS NULL ORDER BY rowid").all(who.trip_id) as { id: string; name: string; planner: number }[];
  let drafts: Draft[] = [];
  if (inbox.read && mayRead) {
    try { drafts = draftsFrom(await inbox.read(email, { ...trip, people: people.map((p) => p.name), sender: who.name }), people); }
    catch (e) { console.error(e); }
  }
  db.prepare("UPDATE sent SET drafts = ? WHERE id = ? AND done = 0").run(JSON.stringify(drafts), id);
  if (!o.send) return;
  // To the address they added here. Without one, to whoever sent it, but never back to an airline or a no-reply.
  const to = who.email ?? (email.forwardedByRule ? null : replyTo(email.from));
  if (!to) return;
  const planners = people.filter((p) => p.planner && p.id !== who.id).map((p) => p.name);
  await o.send(sentInMail(to, who.name, drafts, people.find((p) => p.id === who.id)?.planner ? null : planners[0] ?? null, `${o.url}/#/t/${who.trip_id}/send`)).catch((e) => console.error(e));
}

const replyTo = (from: string) => {
  const a = from.match(/[^\s<>"]+@[^\s<>"]+\.[^\s<>"]+/)?.[0]?.toLowerCase();
  return a && !/no-?reply|mailer-daemon|postmaster/.test(a) ? a : null;
};

interface Row { id: string; person_id: string; email_id: string; at: string; subject: string; body: string; drafts: string | null }
/** What's waiting that this person may see: everyone's for a planner, their own otherwise. */
export function sentOf(db: DB, on: Me, now = new Date()): SentIn[] {
  const rows = db.prepare("SELECT id, person_id, email_id, at, subject, body, drafts FROM sent WHERE trip_id = ? AND done = 0 ORDER BY rowid DESC").all(on.trip.id) as unknown as Row[];
  return rows.filter((r) => on.me.planner || r.person_id === on.me.id).map((r) => ({
    id: r.id, personId: r.person_id, at: r.at, subject: r.subject, text: r.body, ...(r.email_id.startsWith("share:") && { shared: true }),
    files: db.prepare("SELECT id, name, type FROM sent_files WHERE sent_id = ? ORDER BY rowid").all(r.id) as SentIn["files"],
    drafts: r.drafts ? (JSON.parse(r.drafts) as Draft[]) : [],
    reading: !r.drafts && now.getTime() - Date.parse(r.at) < READING_MS,
  }));
}

export function fileOf(db: DB, on: Me, id: string) {
  const f = db.prepare("SELECT f.name, f.type, f.bytes, s.person_id FROM sent_files f JOIN sent s ON s.id = f.sent_id WHERE f.id = ? AND s.trip_id = ?").get(id, on.trip.id) as { name: string; type: string; bytes: Uint8Array; person_id: string } | undefined;
  if (!f || (!on.me.planner && f.person_id !== on.me.id)) throw new HttpError(404, "That file isn't here anymore.");
  return f;
}

const GONE = "Someone has already dealt with that.";
function waiting(db: DB, on: Me, id: string) {
  const r = db.prepare("SELECT person_id, drafts FROM sent WHERE id = ? AND trip_id = ? AND done = 0").get(id, on.trip.id) as { person_id: string; drafts: string | null } | undefined;
  if (!r || (!on.me.planner && r.person_id !== on.me.id)) throw new HttpError(409, GONE);
  return r.drafts ? (JSON.parse(r.drafts) as Draft[]) : [];
}
const clear = (db: DB, id: string) => tx(db, () => {
  db.prepare("DELETE FROM sent_files WHERE sent_id = ?").run(id);
  db.prepare("UPDATE sent SET done = 1, subject = '', body = '', drafts = NULL WHERE id = ?").run(id);
});

/** Drops one thing read from an email, or with no draft the whole of it. The email goes once nothing is left of it. */
export function removeSent(db: DB, on: Me, id: string, draft?: string) {
  const drafts = waiting(db, on, id);
  if (!draft) return clear(db, id);
  const left = drafts.filter((d) => d.id !== draft);
  if (left.length === drafts.length) throw new HttpError(409, GONE);
  if (left.length) db.prepare("UPDATE sent SET drafts = ? WHERE id = ?").run(JSON.stringify(left), id);
  else clear(db, id);
}

/**
 * Saves something that came from an email and takes it off the waiting ones, both or neither, so two planners can't add
 * it twice. `ref` is what the request said it came from: {id, draft, keep}. `keep` is the files that stay with what was added, because the rest are
 * deleted with the email. They're for `person`, or for everyone. `save` answers with the id of what it saved.
 */
export function adding(db: DB, on: Me, ref: unknown, onto: "item" | "stay", person: string | null, save: () => string): string {
  if (!ref || typeof ref !== "object") return save();
  const { id, draft, keep } = ref as { id?: unknown; draft?: unknown; keep?: unknown };
  return tx(db, () => {
    const out = save();
    if (Array.isArray(keep) && keep.length) {
      waiting(db, on, String(id));
      keepFiles(db, on, String(id), keep.map(String), { [onto]: out }, person);
    }
    removeSent(db, on, String(id), typeof draft === "string" ? draft : undefined);
    return out;
  });
}
