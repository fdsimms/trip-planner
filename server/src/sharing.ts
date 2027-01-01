// Sharing into a trip from another app on an iPhone. Somebody taps Share, picks this app and then which trip, and it waits with what's been emailed in until a
// planner adds it (inbox.ts). The owner's choice, 1 January 2027: they pick the trip and press Send (over sending it to the next trip right away, where the
// wrong trip's planners could see it before it was changed).
//
// The card is a program of its own on the phone, without the app's cookie. So the app gives it a key that can do two things: say which trips they're on, and send
// something in. It can't read a trip. It goes through the same browser's places (db.ts), so it stops when that's signed out or their link is replaced.
import { createHash } from "node:crypto";
import { type DB, newId, sha256 } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Inbox, MAX_FILE, MAX_FILES, MAX_TEXT, takeIn } from "./inbox.ts";
import { typeOf } from "./tickets.ts";
import { onTripAs, tripsAs } from "./trips.ts";
import { APP_NAME } from "../../shared/app.ts";
import { rangeText } from "../../shared/dates.ts";
import { inOrder, linkAlone, sharedName } from "../../shared/sharing.ts";
import { sizeText } from "../../shared/tickets.ts";

const OPEN_FIRST = `Open ${APP_NAME} and go to your trip. Then come back and share this again.`;
export const MOST_SHARED = MAX_FILES * MAX_FILE + 100_000;
export const TOO_MUCH = `That's too big. The most is ${MAX_FILES} files of ${sizeText(MAX_FILE)} each.`;

/** This browser's key for sharing, or null when it has no trip open. It's worked out from the cookie, so it's the same each time it's asked for, and the cookie can't be worked out from it. */
export function shareKey(db: DB, key: string | undefined): string | null {
  if (!key || !tripsAs(db, sha256(key)).length) return null;
  const token = createHash("sha256").update(`share ${key}`).digest("base64url");
  db.prepare("INSERT OR IGNORE INTO share_keys (token_hash, key_hash) VALUES (?, ?)").run(sha256(token), sha256(key));
  return token;
}
/** Whose browser a key for sharing came from. */
export function sharer(db: DB, header: string | undefined): string {
  const token = /^Bearer (.+)$/.exec(header ?? "")?.[1];
  const r = token && (db.prepare("SELECT key_hash FROM share_keys WHERE token_hash = ?").get(sha256(token)) as { key_hash: string } | undefined);
  if (!r) throw new HttpError(401, OPEN_FIRST);
  return r.key_hash;
}

/** With each trip's dates in words, and what can be sent at once, so the card needs no copy of either. */
export function shareTrips(db: DB, keyHash: string, today: string) {
  const trips = inOrder(tripsAs(db, keyHash).map(({ id, title, startsOn, endsOn }) => ({ id, title, startsOn, endsOn })), today);
  if (!trips.length) throw new HttpError(401, OPEN_FIRST);
  return { trips: trips.map(({ id, title, startsOn, endsOn }) => ({ id, title, when: startsOn && endsOn ? rangeText(startsOn, endsOn) : "No dates yet" })), most: { files: MAX_FILES, bytes: MAX_FILE, size: sizeText(MAX_FILE) } };
}

/** `id` is the phone's own name for it, so pressing Try again doesn't send it twice. Anything that can't be kept is refused, never left out. */
export function shareIn(db: DB, inbox: Inbox, keyHash: string, tripId: string, b: { id: unknown; text: unknown; files: { name: string; bytes: Buffer }[] }, o: { url: string; now: Date }): { reading: Promise<void> } {
  const on = onTripAs(db, keyHash, tripId);
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (text.length > MAX_TEXT) throw new HttpError(413, "That's too much text. Share the part that's about the trip.");
  if (b.files.length > MAX_FILES) throw new HttpError(400, `Share up to ${MAX_FILES} at a time.`);
  if (!text && !b.files.length) throw new HttpError(400, "There was nothing in that to send. Try a screenshot or a PDF.");
  const files = b.files.map((f) => {
    if (f.bytes.length > MAX_FILE) throw new HttpError(413, `${f.name} is too big. The most is ${sizeText(MAX_FILE)}.`);
    const type = typeOf(f.bytes);
    if (!type) throw new HttpError(400, `${f.name} can't be sent. It has to be a picture or a PDF.`);
    return { name: f.name, type, bytes: f.bytes };
  });
  const sent = { text, files: files.map((f) => ({ id: "", name: f.name, type: f.type })) };
  const once = typeof b.id === "string" && /^[\w-]{8,64}$/.test(b.id) ? b.id : newId();
  const email = { id: `share:${once}`, to: [], from: on.me.name, subject: sharedName(text, files), text, forwardedByRule: false, files };
  // The card has already said that it arrived, so there's no email to say so as well.
  return { reading: takeIn(db, inbox, email, { id: on.me.id, trip_id: on.trip.id, name: on.me.name, email: null }, { ...o, send: null, read: !linkAlone(sent) }) };
}
