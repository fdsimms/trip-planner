import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, clock, day, link, notPast, number, oneOf, text, whole, yes } from "./check.ts";
import { namedOn, partsFor, sleepers, staysHere } from "../../shared/rules.ts";
import { bringers } from "../../shared/pets.ts";
import { bothersOf, isHotel } from "../../shared/hotel.ts";
import { type Guest, hotelKey, pageKey, partKey, stillTrue, type There } from "./seen.ts";
import { cleanWeight, petsOf } from "./pets.ts";
import { answeringFor, type For, theyAnswered } from "./answering.ts";
import type { Me } from "./trips.ts";
import { CANCEL_POLICIES, LONG_STAY, policyDays, policySite } from "../../shared/refunds.ts";
import { nightsBetween } from "../../shared/dates.ts";
import { MOST_CENTS, amountProblem } from "../../shared/costs.ts";
import { mergeList, mergeRooms } from "../../shared/edits.ts";
import { CURRENCIES, KINDS, PARTS, PHOTO_KINDS, type Answer, type Part, type Pet, type Photo, type PhotoKind, type Room, type StayFacts } from "../../shared/types.ts";

export const BLANK: StayFacts = {
  title: "", town: "", url: "", kind: "unknown", via: "", address: "", lat: null, lng: null, spot: "rough", around: "unknown", neighbors: "unknown", aroundNote: "",
  doorSteps: null, stairsNote: "", nearby: [], nearbyNote: "", totalCents: null, currency: "CAD", cancelPolicy: "", cancelBy: null, partBy: null, partPercent: null, costNote: "", pets: {}, petFeeCents: null, petLimit: null, petRules: "",
  doorCode: "", arriveNote: "", checkInFrom: "", checkOutBy: "", leaveNote: "", confirmation: "", phone: "", checkIn: null, checkOut: null, answerBy: null, booked: false, who: [], shown: false,
};

const coord = (v: unknown, max: number) => {
  if (v == null) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > max) throw new HttpError(400, "That spot isn't on the map.");
  return v;
};

/** What was sent over what's there, checked. A field that isn't sent stays as it was. */
export function cleanFacts(old: StayFacts, b: Body): StayFacts {
  const has = (k: keyof StayFacts) => k in b;
  const f: StayFacts = { ...old };
  if (has("title")) f.title = text(b.title, "The place's name", 80, true);
  if (has("town")) f.town = text(b.town, "The town", 80);
  if (has("url")) f.url = link(b.url);
  if (has("kind")) f.kind = oneOf(b.kind, [...KINDS], "The kind of place");
  if (has("via")) f.via = text(b.via, "Where it's booked", 40);
  if (has("address")) f.address = text(b.address, "The address", 200);
  if (has("lat") || has("lng")) {
    f.lat = coord(b.lat, 90);
    f.lng = coord(b.lng, 180);
    if ((f.lat == null) !== (f.lng == null)) throw new HttpError(400, "That spot isn't on the map.");
  }
  if (has("spot")) f.spot = oneOf(b.spot, ["exact", "rough"], "Where it is");
  if (has("around")) f.around = oneOf(b.around, ["town", "edge", "alone", "unknown"], "What's around it");
  if (has("neighbors")) f.neighbors = oneOf(b.neighbors, ["next", "near", "far", "unknown"], "The nearest house");
  for (const k of ["aroundNote", "stairsNote", "nearbyNote", "costNote", "arriveNote", "leaveNote"] as const) if (has(k)) f[k] = text(b[k], "That note", 600);
  if (has("checkInFrom")) f.checkInFrom = clock(b.checkInFrom, "The check-in time") ?? "";
  if (has("checkOutBy")) f.checkOutBy = clock(b.checkOutBy, "The check-out time") ?? "";
  if (has("doorCode")) f.doorCode = text(b.doorCode, "The door code", 40);
  if (has("confirmation")) f.confirmation = text(b.confirmation, "The confirmation number", 60);
  if (has("phone")) f.phone = number(b.phone);
  if (has("doorSteps")) f.doorSteps = whole(b.doorSteps, "The number of steps", 200);
  if (has("nearby")) {
    if (!Array.isArray(b.nearby) || b.nearby.length > 8) throw new HttpError(400, "List up to 8 things nearby.");
    f.nearby = b.nearby.map((n: Body) => ({ what: text(n?.what, "What's nearby", 60, true), minutes: whole(n?.minutes, "The minutes", 1440) ?? 0, how: oneOf(n?.how, ["walk", "drive"], "How you get there") }));
  }
  if (has("totalCents")) f.totalCents = whole(b.totalCents, "The price", MOST_CENTS);
  if (has("currency")) f.currency = oneOf(b.currency, CURRENCIES, "The currency");
  if (has("pets")) f.pets = cleanAllowed(old.pets, b.pets);
  if (has("petFeeCents")) f.petFeeCents = whole(b.petFeeCents, "The pet fee", MOST_CENTS);
  if (has("petLimit")) f.petLimit = cleanWeight(b.petLimit, "The weight limit");
  if (has("petRules")) f.petRules = text(b.petRules, "The rules for pets", 600);
  const parts = [f.totalCents, f.petFeeCents].map((n) => (n == null ? null : amountProblem(n, f.currency))).find(Boolean);
  if (parts) throw new HttpError(400, parts);
  if (has("checkIn")) f.checkIn = day(b.checkIn, "The first night");
  if (has("checkOut")) f.checkOut = day(b.checkOut, "The day you leave");
  if (has("answerBy")) f.answerBy = day(b.answerBy, "The day to answer by");
  if (f.checkIn && f.checkOut && f.checkOut <= f.checkIn) throw new HttpError(400, "The day you leave has to be after the first night.");
  cleanRefund(f, old, b);
  if (has("booked")) f.booked = yes(b.booked);
  if (has("who")) {
    if (!Array.isArray(b.who) || b.who.some((p) => typeof p !== "string")) throw new HttpError(400, "Pick who's staying there.");
    f.who = [...new Set(b.who as string[])];
  }
  if (has("shown")) f.shown = yes(b.shown);
  if (!f.title) throw new HttpError(400, "Give the place a name first.");
  return f;
}

/** Whether each kind of pet can stay (`petKey`, shared/pets.ts), with what was sent over what was there. "unknown" takes back what was said. */
function cleanAllowed(old: StayFacts["pets"], sent: unknown): StayFacts["pets"] {
  if (!sent || typeof sent !== "object" || Array.isArray(sent) || Object.keys(sent).some((k) => k.length > 20)) throw new HttpError(400, "Say which pets are allowed.");
  const out = { ...old };
  for (const [key, v] of Object.entries(sent)) {
    const said = oneOf(v, ["yes", "no", "unknown"], "Whether pets are allowed");
    if (said === "unknown") delete out[key];
    else out[key] = said;
  }
  return out;
}

/** A day with no policy named was typed in: places saved before there were policies are like this. */
const typed = (f: StayFacts) => (f.cancelPolicy === "" && (f.cancelBy || f.partBy) ? "custom" : f.cancelPolicy);

/** Runs once the dates are in, since a named policy counts back from the first night. */
function cleanRefund(f: StayFacts, old: StayFacts, b: Body) {
  if ("cancelPolicy" in b) f.cancelPolicy = oneOf(b.cancelPolicy, [...CANCEL_POLICIES], "The refund policy");
  const sent = {
    cancelBy: "cancelBy" in b ? day(b.cancelBy, "The last day to cancel") : undefined,
    partBy: "partBy" in b ? day(b.partBy, "The last day to get part of it back") : undefined,
    partPercent: "partPercent" in b ? whole(b.partPercent, "The percent", 99) : undefined,
  };
  // A page opened before there were policies, or Claude, can send a different day under a named one. Theirs is kept.
  const retyped = f.cancelPolicy === old.cancelPolicy && sent.cancelBy !== undefined && sent.cancelBy !== old.cancelBy;
  if (retyped && (policySite(f.cancelPolicy) || f.cancelPolicy === "none")) Object.assign(f, { cancelPolicy: "custom", partBy: null, partPercent: null });
  if (policySite(f.cancelPolicy) === "Airbnb" && f.checkIn && f.checkOut && nightsBetween(f.checkIn, f.checkOut) >= LONG_STAY)
    throw new HttpError(400, `Airbnb has other refund rules from ${LONG_STAY} nights. Pick "Something else" and type the dates.`);
  if (policySite(f.cancelPolicy)) Object.assign(f, policyDays(f.cancelPolicy, f.checkIn));
  else if (f.cancelPolicy === "none") Object.assign(f, policyDays("none", null));
  else {
    for (const k of ["cancelBy", "partBy"] as const) if (sent[k] !== undefined) f[k] = sent[k];
    if (sent.partPercent !== undefined) f.partPercent = sent.partPercent;
    if (!f.partBy) f.partPercent = null;
    else if (!f.partPercent) throw new HttpError(400, "Say what percent comes back, from 1 to 99.");
    if (f.partBy && f.cancelBy && f.partBy <= f.cancelBy) throw new HttpError(400, "The last day for part of it has to be after the last day for all of it.");
    // "Don't know" drops the days there were. A day sent with nothing else said is a typed one.
    if (f.cancelPolicy === "" && old.cancelPolicy !== "") Object.assign(f, policyDays("", null));
    f.cancelPolicy = typed(f);
  }
}

export interface StayRow {
  id: string;
  facts: StayFacts;
}
export const staysOf = (db: DB, tripId: string): StayRow[] =>
  (db.prepare("SELECT id, facts FROM stays WHERE trip_id = ? ORDER BY rowid").all(tripId) as { id: string; facts: string }[]).map((r) => {
    const facts: StayFacts = { ...BLANK, ...JSON.parse(r.facts) };
    return { id: r.id, facts: { ...facts, cancelPolicy: typed(facts) } };
  });
export function stayIn(db: DB, tripId: string, id: string): StayRow {
  const s = staysOf(db, tripId).find((x) => x.id === id);
  if (!s) throw new HttpError(404, "That place isn't here anymore.");
  return s;
}
export function removeStay(db: DB, tripId: string, id: string) {
  stayIn(db, tripId, id);
  db.prepare("DELETE FROM stays WHERE id = ?").run(id);
}
export function removePhoto(db: DB, tripId: string, id: string) {
  const gone = db.prepare("DELETE FROM photos WHERE id = ? AND stay_id IN (SELECT id FROM stays WHERE trip_id = ?)").run(id, tripId);
  if (!gone.changes) throw new HttpError(404, "That picture isn't here anymore.");
}
export function roomsOf(db: DB, stayId: string): Room[] {
  const who = db.prepare("SELECT room_id, person_id FROM room_people WHERE stay_id = ? ORDER BY rowid").all(stayId) as { room_id: string; person_id: string }[];
  return (db.prepare("SELECT id, name, bed, steps, shower, note FROM rooms WHERE stay_id = ? ORDER BY sort").all(stayId) as unknown as Omit<Room, "people">[]).map((r) => ({ ...r, people: who.filter((w) => w.room_id === r.id).map((w) => w.person_id) }));
}
export const photosOf = (db: DB, stayId: string): Photo[] =>
  (db.prepare("SELECT id, kind, room_id FROM photos WHERE stay_id = ? ORDER BY rowid").all(stayId) as { id: string; kind: PhotoKind; room_id: string | null }[]).map((p) => ({ id: p.id, kind: p.kind, roomId: p.room_id }));

const things = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : null) as Body[] | null;
/** The rooms and what's nearby, with what somebody else changed since the page was opened. `was` is what it opened with, and only the page sends it. */
function withOthers(db: DB, id: string, old: StayFacts, b: Body): Body {
  const was = (b.was && typeof b.was === "object" ? b.was : {}) as Body;
  const rooms = (v: unknown) => things(v)?.map((r) => ({ ...r, id: typeof r.id === "string" ? r.id : "", people: Array.isArray(r.people) ? (r.people as string[]) : [] })) ?? null;
  const [near, nearWas, sent, roomsWas] = [things(b.nearby), things(was.nearby), rooms(b.rooms), rooms(was.rooms)];
  return { ...b, ...(near && nearWas ? { nearby: mergeList(nearWas, near, old.nearby as unknown as Body[]) } : {}), ...(sent && roomsWas ? { rooms: mergeRooms(roomsWas, sent, rooms(roomsOf(db, id))!) } : {}) };
}

export function saveStay(db: DB, tripId: string, id: string | null, sent: Body, people: ReadonlySet<string>, at: string): string {
  return tx(db, () => {
    const old = id ? stayIn(db, tripId, id).facts : BLANK;
    const b = id ? withOthers(db, id, old, sent) : sent;
    const facts = cleanFacts(old, b);
    if ("who" in b) {
      if (facts.who.some((p) => !people.has(p))) throw new HttpError(400, "Pick people who are on the trip.");
      // Everyone, named one by one, is still everyone, so someone added later is too.
      if (facts.who.length === people.size) facts.who = [];
    }
    if (facts.answerBy !== old.answerBy) notPast(facts.answerBy, at, "The day to answer by");
    const stayId = id ?? newId();
    if (id) db.prepare("UPDATE stays SET facts = ? WHERE id = ?").run(JSON.stringify(facts), id);
    else db.prepare("INSERT INTO stays (id, trip_id, facts, created_at) VALUES (?, ?, ?, ?)").run(stayId, tripId, JSON.stringify(facts), at);
    if ("rooms" in b) saveRooms(db, stayId, b.rooms, people);
    if (roomsOf(db, stayId).some((r) => r.people.some((p) => !namedOn(facts, p)))) throw new HttpError(400, "Someone in a room isn't picked as staying there. Take them out of the room, or add them to who's staying.");
    return stayId;
  });
}

function saveRooms(db: DB, stayId: string, sent: unknown, people: ReadonlySet<string>) {
  if (!Array.isArray(sent) || sent.length > 20) throw new HttpError(400, "A place can have up to 20 rooms.");
  const here = new Set(roomsOf(db, stayId).map((r) => r.id));
  const kept = new Set<string>();
  const placed = new Set<string>();
  db.prepare("DELETE FROM room_people WHERE stay_id = ?").run(stayId);
  sent.forEach((r: Body, i) => {
    const row = [text(r?.name, "The room's name", 60, true), text(r.bed, "The bed", 60), whole(r.steps, "The number of steps", 200), oneOf(r.shower, ["own", "shared", "unknown"], "The shower"), text(r.note, "The room's note", 400), i] as const;
    let id = typeof r.id === "string" && here.has(r.id) && !kept.has(r.id) ? r.id : null;
    if (id) db.prepare("UPDATE rooms SET name = ?, bed = ?, steps = ?, shower = ?, note = ?, sort = ? WHERE id = ?").run(...row, id);
    else db.prepare("INSERT INTO rooms (name, bed, steps, shower, note, sort, id, stay_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(...row, (id = newId()), stayId);
    kept.add(id);
    for (const p of Array.isArray(r.people) ? r.people : []) {
      if (!people.has(p) || placed.has(p)) throw new HttpError(400, "Each person can only be in one room.");
      placed.add(p);
      db.prepare("INSERT INTO room_people (stay_id, person_id, room_id) VALUES (?, ?, ?)").run(stayId, p, id);
    }
  });
  for (const id of here) if (!kept.has(id)) db.prepare("DELETE FROM rooms WHERE id = ?").run(id);
}

/** Who's bringing a pet to a place, of those staying there. */
export const petPeopleAt = (facts: StayFacts, people: Guest[], pets: Pet[]): string[] => bringers(pets, sleepers(facts, people)).map((p) => p.id);

const isAnswer = (v: unknown): Answer => oneOf(v, ["works", "unsure", "no"], "Your answer");
/** Whose answer it is, once it's sure there's something for them to answer. What's there is what that person would be shown. */
function answerer(db: DB, on: Me, stayId: string, b: Body): { whose: For; there: There; parts: Part[] } {
  const { facts } = stayIn(db, on.trip.id, stayId);
  if (!facts.shown && !on.me.planner) throw new HttpError(404, "That place isn't here anymore.");
  const whose = answeringFor(db, on, b), who = whose.person;
  if (whose.by && !facts.shown) throw new HttpError(409, "Only planners see this place. Show it to everyone first.");
  if (!staysHere(facts, who)) throw new HttpError(409, whose.by ? `${who.name} isn't staying there, so there's nothing to answer.` : "You aren't staying there, so there's nothing to answer.");
  const pets = petsOf(db, on.trip.id);
  return { whose, there: { facts, rooms: roomsOf(db, stayId), photos: photosOf(db, stayId), people: on.people, pets }, parts: partsFor({ petPeople: petPeopleAt(facts, on.people, pets) }, who.id) };
}
/** Saves one part's answer. False when it's a planner's, and that person has answered it themselves. */
function keepAnswer(db: DB, stayId: string, { person, by }: For, part: Part, answer: Answer, note: string, key: string, at: string): boolean {
  // The time only moves when something is different, so saying the same again isn't news. An answer of their own about what was there before doesn't
  // count anymore, so a planner can answer for them about what's there now.
  return !!db.prepare("INSERT INTO answers (stay_id, person_id, part, answer, note, seen_key, at, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET at = CASE WHEN answer = excluded.answer AND note = excluded.note AND seen_key = excluded.seen_key AND by IS excluded.by THEN at ELSE excluded.at END, answer = excluded.answer, note = excluded.note, seen_key = excluded.seen_key, by = excluded.by WHERE excluded.by IS NULL OR answers.by IS NOT NULL OR answers.seen_key != excluded.seen_key").run(stayId, person.id, part, answer, answer === "works" ? "" : note, key, at, by).changes;
}
/** Which parts to tell whoever is planning about, and whose answer it was. */
export interface Answered { parts: Part[]; whose: For }

/** Their own, or what a planner went through with them. Either way it's about what that person would be shown. Says whose it was. */
export function saveAnswer(db: DB, on: Me, stayId: string, b: Body, at: string): Answered {
  if (b.whole === true) return saveHotelAnswer(db, on, stayId, b, at);
  const part = oneOf(b.part, PARTS, "That part");
  const { whose, there, parts } = answerer(db, on, stayId, b), who = whose.person;
  if (!parts.includes(part)) throw new HttpError(409, whose.by ? `${who.name} isn't bringing a pet there, so there's nothing to answer.` : "You aren't bringing a pet there, so there's nothing to answer.");
  const answer = isAnswer(b.answer), key = partKey(part, there, who.id);
  if (b.key !== key) throw new HttpError(409, "This part just changed. Take another look, then answer again.");
  if (whose.by && !openTo(db, stayId, there, [part], who.id).length) throw theyAnswered(whose);
  if (!keepAnswer(db, stayId, whose, part, answer, text(b.note, "Your note", 400), key, at)) throw theyAnswered(whose);
  return { parts: [part], whose };
}

/** What a planner can answer for somebody: every part they haven't answered themselves. */
export const openParts = (parts: Part[], theirs: { part: Part; by: string | null; stale: boolean }[]): Part[] => parts.filter((part) => !theirs.some((a) => a.part === part && !a.stale && !a.by));
const openTo = (db: DB, stayId: string, there: There, parts: Part[], person: string): Part[] =>
  openParts(parts, (db.prepare("SELECT part, seen_key, by FROM answers WHERE stay_id = ? AND person_id = ?").all(stayId, person) as { part: Part; seen_key: string; by: string | null }[]).map((a) => ({ ...a, stale: !stillTrue(a.seen_key, a.part, there, person) })));

/** One answer to a hotel's whole page. It works, or they say which of what's on it doesn't (`BOTHERS`, shared/hotel.ts), and everything else on it does. */
function saveHotelAnswer(db: DB, on: Me, stayId: string, b: Body, at: string): Answered {
  const { whose, there, parts: all } = answerer(db, on, stayId, b), who = whose.person;
  if (!isHotel(there.facts)) throw new HttpError(409, "This isn't down as a hotel anymore. Open its page again, then answer.");
  const answer = isAnswer(b.answer), parts = whose.by ? openTo(db, stayId, there, all, who.id) : all;
  if (!parts.length) throw theyAnswered(whose);
  if (b.key !== pageKey(parts, there, who.id)) throw new HttpError(409, "This hotel just changed. Take another look, then answer again.");
  const picked = Array.isArray(b.bothers) ? b.bothers : [], not = answer === "works" ? [] : bothersOf(parts).filter((x) => picked.includes(x.key)).map((x) => x.part);
  if (answer !== "works" && !not.length) throw new HttpError(400, "Pick at least one thing that bothers you, so whoever is planning knows what to change.");
  const note = text(b.note, "Your note", 400);
  tx(db, () => {
    for (const part of parts) if (!keepAnswer(db, stayId, whose, part, not.includes(part) ? answer : "works", part === not[0] ? note : "", hotelKey(part, there, who.id), at)) throw theyAnswered(whose);
  });
  return { parts: not.length ? not : parts, whose };
}

export const MAX_PHOTO = 2_500_000;
const MAX_PHOTOS = 40;
/** What the bytes are, whatever the browser called them. Anything else, SVG above all, could run as a page. */
export function pictureType(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}
export function addPhoto(db: DB, tripId: string, stayId: string, kind: string | undefined, roomId: string | undefined, bytes: Buffer): string {
  stayIn(db, tripId, stayId);
  const k = oneOf(kind, PHOTO_KINDS, "What the picture shows");
  if (k === "room" && !roomsOf(db, stayId).some((r) => r.id === roomId)) throw new HttpError(400, "Save the room first, then add its picture.");
  if (bytes.length > MAX_PHOTO) throw new HttpError(413, "That picture is too big. Try a smaller one.");
  const type = pictureType(bytes);
  if (!type) throw new HttpError(400, "That isn't a picture this app can show. Try a JPEG or PNG.");
  if (photosOf(db, stayId).length >= MAX_PHOTOS) throw new HttpError(400, `A place can have ${MAX_PHOTOS} pictures. Take one off first.`);
  const id = newId();
  db.prepare("INSERT INTO photos (id, stay_id, kind, room_id, type, bytes) VALUES (?, ?, ?, ?, ?, ?)").run(id, stayId, k, k === "room" ? roomId! : null, type, bytes);
  return id;
}
