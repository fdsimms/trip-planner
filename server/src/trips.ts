import { MOST_DAYS_LATER, isTaxi, isTravel } from "../../shared/flights.ts";
import { dropOf, mayChangeRide } from "../../shared/taxis.ts";
import { moveTripPhoto, tripPhotoOf } from "./tripPhoto.ts";
import { CURRENCIES, type Currency } from "../../shared/types.ts";
import { HANDLES, PAY_KINDS, PAY_NAMES, type PayWays } from "../../shared/pay.ts";
import { MOST_CENTS, alreadyPaid, leftOfPlanned, amountsProblem } from "../../shared/costs.ts";
import { pursesOf } from "../../shared/purse.ts";
import { mergeList } from "../../shared/edits.ts";
import { type DB, newId, newToken, sha256, tx } from "./db.ts";
import { checksNow, fineOn } from "./drives.ts";
import { HttpError } from "./errors.ts";
import { type Body, clock, day, link, notPast, number, oneOf, text, whole, yes } from "./check.ts";
import { sentOf } from "./inbox.ts";
import { openParts, petPeopleAt, photosOf, roomsOf, staysOf } from "./stays.ts";
import { pageKey, partKey, stillTrue } from "./seen.ts";
import { isHotel } from "../../shared/hotel.ts";
import { cleanPets, petsOf } from "./pets.ts";
import { keepsSomeone, saveRide, taxisOf } from "./taxis.ts";
import { airportIn } from "./airports.ts";
import { addDays, dayKey, daysBetween } from "../../shared/dates.ts";
import { dayNotesOf, stopsOf } from "./stops.ts";
import { souvenirsOf } from "./souvenirs.ts";
import { type TimeChange, ACTIVITIES, ITEM_KINDS, SCENES, STATUSES, USES_APP, type Answer, type Cost, type Item, type Part, type Person, type PhoneBy, type Scene, type TripCard, type TripView, type UsesApp } from "../../shared/types.ts";
import { datesOf, movePlan, setDates, span } from "./dates.ts";
import { datesLeft } from "../../shared/when.ts";
import { type Account, accountOf, keep } from "./accounts.ts";
import { choosingPlaces, inOrder, isIdea, isReady, isSkipped, partsFor, staysHere } from "../../shared/rules.ts";
import { isAsked } from "../../shared/asked.ts";
import { answeringFor, theyAnswered } from "./answering.ts";
import { plannedOf } from "./planned.ts";
import { isPartOfIt, offView } from "./off.ts";
import { ticketsOf } from "./tickets.ts";
import { setSpend, setWants, wantsOf } from "./wants.ts";
import { whoIsIn } from "../../shared/off.ts";
import { carsOf, travelOf } from "./travel.ts";
import { newsFor } from "./news.ts";
import { newFor } from "./changes.ts";
import { mineOf } from "./todos.ts";
import { jobsFor } from "./jobs.ts";
import { addComment, mayTalk, removeComment, sawComments, talkOf, type Thing } from "./comments.ts";

export interface TripRow { id: string; title: string; /** '' for both until the dates are picked. */ starts_on: string; ends_on: string; asking: number; dates_by: string | null; token: string; notes: string; scene: Scene; draft_days: number; time_zone: string; time_changes: string; currencies: string; /** When the group was last sent what changed (changes.ts). */ told: string | null }
export interface PersonRow { id: string; phone: string; phone_by: string | null; phone_at: string | null; purse: string | null; shown_in: Currency | null; calendar: string | null; trip_id: string; name: string; color: number; planner: number; token: string; app: UsesApp; wants: string | null; wants_by: string | null; joined_at: string | null; dates_note: string; account_id: string | null; link_sent_at: string | null; email: string | null; arrives: string | null; leaves: string | null; pay: string | null; /** Where they set out from, or "". Only they are ever sent it. */ home: string; no_alerts: number; no_daily: number; /** When they were taken off the trip (off.ts). */ off_at: string | null; leaving: string | null }
export interface Me { trip: TripRow; me: { id: string; name: string; planner: boolean }; person: PersonRow; /** Everyone who's coming. */ people: PersonRow[]; /** Who isn't anymore (off.ts). */ off: PersonRow[]; /** Who this browser is signed in as, if anyone. */ account?: Account; /** A planner looking at the trip as this person gets it (`lookingAs`). */ preview?: boolean; /** Which browser, app or connected app is asking. */ keyHash?: string }

const NOT_ON_IT = "You can't open this trip here. Your link may have been replaced, so ask whoever is planning it for the new one.";
/** Everyone there has been, who isn't coming anymore too. */
const everyoneOf = (db: DB, tripId: string) => db.prepare("SELECT p.*, a.email FROM people p LEFT JOIN accounts a ON a.id = p.account_id WHERE p.trip_id = ? ORDER BY p.rowid").all(tripId) as unknown as PersonRow[];

/** The trip and who's asking, or an error that doesn't say whether the trip exists. Every route on a trip starts here. Someone who isn't coming
 *  anymore is refused, but by the few routes that let them see and settle what they owe (`off`). */
export const onTrip = (db: DB, key: string | undefined, tripId: string, off: "refuse" | "allow" = "refuse"): Me => onTripAs(db, key && sha256(key), tripId, off);
/** The same for a key that's already a row in devices, as a connected app's is (oauth.ts). */
export function onTripAs(db: DB, keyHash: string | undefined, tripId: string, off: "refuse" | "allow" = "refuse"): Me {
  const place = keyHash ? (db.prepare("SELECT person_id FROM places WHERE key_hash = ? AND trip_id = ?").get(keyHash, tripId) as { person_id: string } | undefined) : undefined;
  if (!place) throw new HttpError(401, NOT_ON_IT);
  return { ...standFor(db, tripId, place.person_id, off, accountOf(db, keyHash!)), keyHash };
}
/** Everything a trip is asked for starts from this: the trip, and who's looking at it. */
function standFor(db: DB, tripId: string, personId: string, off: "refuse" | "allow", account?: Account): Me {
  const trip = db.prepare("SELECT * FROM trips WHERE id = ?").get(tripId) as unknown as TripRow;
  const all = everyoneOf(db, tripId);
  const p = all.find((x) => x.id === personId)!;
  if (p.off_at && off === "refuse") throw new HttpError(403, "You're not coming on this trip anymore. Ask whoever is planning it to put you back.");
  return { trip, me: { id: p.id, name: p.name, planner: !!p.planner }, person: p, people: all.filter((x) => !x.off_at), off: all.filter((x) => x.off_at), account };
}
/** For telling somebody something when nobody is asking (notify.ts). */
export const onTripFor = (db: DB, tripId: string, personId: string): Me => standFor(db, tripId, personId, "refuse");
/** For a calendar that reads somebody's days by itself. The link is only for that (calendarFile), and stops when they turn it off, aren't coming, or get a new link. */
export function onTripByCalendar(db: DB, token: string): Me {
  const p = token ? (db.prepare("SELECT id, trip_id FROM people WHERE calendar = ?").get(token) as { id: string; trip_id: string } | undefined) : undefined;
  if (!p) throw new HttpError(404, "This calendar link was turned off.");
  return standFor(db, p.trip_id, p.id, "refuse");
}
export const setCalendar = (db: DB, on: Me, wanted: boolean) => void db.prepare("UPDATE people SET calendar = ? WHERE id = ?").run(wanted ? (on.person.calendar ?? newToken()) : null, on.me.id);
export function planning(on: Me): Me {
  if (!on.me.planner) throw new HttpError(403, "Only someone planning the trip can change that.");
  return on;
}

/**
 * For a planner to see what somebody who isn't planning is sent: that person's view, without what's theirs alone (their own packing, souvenirs and to-dos,
 * which of everyone's things they've packed, where they set out from, their calendar link and the currency they see). It only reads (the owner's choice, 2 January 2027, over opening their link, and
 * over one view for anyone who isn't planning).
 */
export function lookingAs(on: Me, personId: string): Me {
  planning(on);
  const p = on.people.find((x) => x.id === personId);
  if (!p || p.planner || p.app !== "yes") throw new HttpError(404, "You can only look as someone who's coming, uses the app and isn't planning the trip.");
  return { trip: on.trip, me: { id: p.id, name: p.name, planner: false }, person: p, people: on.people, off: on.off, preview: true };
}

/** The trips a browser has open, with the ones they aren't coming on anymore, where they see what they owe. */
export const tripsFor = (db: DB, key: string | undefined): TripCard[] => (key ? tripsOf(db, sha256(key)) : []);
/** The trips something acting for them can see and change. */
export const tripsAs = (db: DB, keyHash: string): TripCard[] => tripsOf(db, keyHash).filter((t) => !t.off);
function tripsOf(db: DB, keyHash: string): TripCard[] {
  const trips = db.prepare("SELECT t.id, t.title, NULLIF(t.starts_on, '') AS startsOn, NULLIF(t.ends_on, '') AS endsOn, p.name, p.off_at FROM places x JOIN trips t ON t.id = x.trip_id JOIN people p ON p.id = x.person_id WHERE x.key_hash = ? ORDER BY t.starts_on = '' DESC, t.starts_on DESC").all(keyHash) as unknown as (TripCard & { off_at: string | null })[];
  const coming = db.prepare("SELECT id, name, color FROM people WHERE trip_id = ? AND off_at IS NULL ORDER BY rowid");
  // Who's on it is part of the trip, which somebody who isn't coming isn't told about.
  return trips.map(({ off_at, ...t }) => (off_at ? { ...t, off: true } : { ...t, people: coming.all(t.id) as unknown as TripCard["people"] }));
}

const nameOf = (v: unknown, people: PersonRow[], except?: string) => {
  const name = text(v, "The name", 30, true);
  const taken = people.find((p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase());
  if (taken?.off_at) throw new HttpError(409, `${taken.name} was on this trip before. Under Who's coming, press "Put ${taken.name} back". If this is somebody else, add an initial to tell them apart.`);
  if (taken) throw new HttpError(409, `There's already a ${name} on this trip. Add an initial to tell them apart.`);
  return name;
};
const insertPerson = (db: DB, tripId: string, name: string, color: number, planner: boolean) => {
  const id = newId();
  db.prepare("INSERT INTO people (id, trip_id, name, color, planner, token) VALUES (?, ?, ?, ?, ?, ?)").run(id, tripId, name, color % 8, planner ? 1 : 0, newToken());
  return id;
};
const remember = (db: DB, key: string, tripId: string, personId: string, at: string) => rememberAs(db, sha256(key), tripId, personId, at);
const rememberAs = (db: DB, keyHash: string, tripId: string, personId: string, at: string) => {
  db.prepare("INSERT INTO devices (key_hash, trip_id, person_id) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET person_id = excluded.person_id").run(keyHash, tripId, personId);
  db.prepare("UPDATE people SET joined_at = COALESCE(joined_at, ?) WHERE id = ?").run(at, personId);
  // Someone who's signed in keeps the trip a link opened.
  const account = accountOf(db, keyHash);
  if (account) keep(db, account.id, personId);
};

const sceneOf = (v: unknown) => oneOf(v, SCENES, "The kind of place");
function zoneOf(v: unknown): string {
  const zone = text(v, "The time zone", 60);
  try {
    if (zone) new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    throw new HttpError(400, "That isn't a time zone. Write it like America/Halifax.");
  }
  return zone;
}

export const startTrip = (db: DB, key: string, b: Body, at: string): string => startTripAs(db, sha256(key), b, at);
export function startTripAs(db: DB, keyHash: string, b: Body, at: string): string {
  const title = text(b.title, "Where you're going", 60, true);
  // Without either, the dates are still to be agreed on.
  const [from, to] = b.startsOn || b.endsOn ? span(b) : ["", ""];
  const scene = sceneOf(b.scene ?? "harbor");
  const names = [b.name, ...(Array.isArray(b.others) ? b.others : [])];
  if (names.length > 30) throw new HttpError(400, "A trip can have up to 30 people.");
  return tx(db, () => {
    const id = newId();
    db.prepare("INSERT INTO trips (id, title, starts_on, ends_on, asking, token, created_at, scene) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, title, from, to, from ? 0 : 1, newToken(), at, scene);
    names.forEach((n, i) => {
      const person = insertPerson(db, id, nameOf(n, everyoneOf(db, id)), i, i === 0);
      if (i === 0) rememberAs(db, keyHash, id, person, at);
    });
    return id;
  });
}
function changesOf(v: unknown): TimeChange[] {
  if (!Array.isArray(v) || v.length > 10) throw new HttpError(400, "The time can change up to 10 times.");
  const out = v.map((c: Body) => {
    const [from, zone] = [day(c?.from, "The day the time changes"), zoneOf(c?.zone)];
    if (!from || !zone) throw new HttpError(400, "Say which day the time changes, and to which time zone.");
    return { from, zone };
  }).sort((a, b) => a.from.localeCompare(b.from));
  if (new Set(out.map((c) => c.from)).size < out.length) throw new HttpError(400, "The time can only change once on a day.");
  return out;
}
/** Says how many things on the plan went back to the ideas. */
export function changeTrip(db: DB, on: Me, b: Body): number | void {
  if ("draftDays" in b) return void setDraftDays(db, on, b.draftDays);
  // What the page opened with. Only the page sends it, so what somebody else has added to a list since is kept.
  const was = (b.was && typeof b.was === "object" ? b.was : {}) as Body;
  if ("currencies" in b) return void setCurrencies(db, on, Array.isArray(b.currencies) && Array.isArray(was.currencies) ? mergeList<unknown>(was.currencies, b.currencies, JSON.parse(on.trip.currencies)) : b.currencies);
  if ("notes" in b) {
    const notes = text(b.notes, "Good to know", 4000);
    const merged = typeof was.notes === "string" ? mergeList(was.notes.split("\n"), notes.split("\n"), on.trip.notes.split("\n")).join("\n") : notes;
    return void db.prepare("UPDATE trips SET notes = ? WHERE id = ?").run(text(merged, "Good to know", 4000), on.trip.id);
  }
  // A field that isn't sent stays as it was. Sending no days while there are some is refused, since they can't be cleared.
  const [from, to] = !("startsOn" in b || "endsOn" in b) ? [on.trip.starts_on, on.trip.ends_on] : on.trip.starts_on || b.startsOn || b.endsOn ? span(b) : ["", ""];
  const title = b.title === undefined ? on.trip.title : text(b.title, "Where you're going", 60, true);
  const scene = b.scene === undefined ? on.trip.scene : sceneOf(b.scene);
  const zone = b.timeZone === undefined ? on.trip.time_zone : zoneOf(b.timeZone);
  const changes = b.timeChanges === undefined ? on.trip.time_changes : JSON.stringify(changesOf(b.timeChanges));
  return tx(db, () => {
    db.prepare("UPDATE trips SET title = ?, scene = ?, time_zone = ?, time_changes = ? WHERE id = ?").run(title, scene, zone, changes, on.trip.id);
    if (b.photoAt !== undefined) moveTripPhoto(db, on.trip.id, b.photoAt);
    // The same dates again is only a new name, so people who are being asked still are.
    if (from === on.trip.starts_on && to === on.trip.ends_on) return 0;
    // A page from before this was asked doesn't say, and then the plan stays where it is.
    if (b.movePlan === true) movePlan(db, on, from, b.timeChanges !== undefined);
    return setDates(db, on.trip.id, from, to);
  });
}

/** Which currencies money forms offer. One that's already in use stays offered without being picked. */
function setCurrencies(db: DB, on: Me, v: unknown) {
  if (!Array.isArray(v) || !v.length) throw new HttpError(400, "Pick at least one currency.");
  const picked = new Set(v.map((c) => oneOf(c, CURRENCIES, "The currency")));
  db.prepare("UPDATE trips SET currencies = ? WHERE id = ?").run(JSON.stringify(CURRENCIES.filter((c) => picked.has(c))), on.trip.id);
}

/** The draft has at least the days something is on. */
function setDraftDays(db: DB, on: Me, v: unknown) {
  if (on.trip.starts_on) throw new HttpError(400, "The dates are picked, so the trip's days are already there.");
  const n = whole(v, "The number of days", 90) ?? 0;
  const used = (db.prepare("SELECT MAX(draft_day) AS n FROM items WHERE trip_id = ?").get(on.trip.id) as { n: number | null }).n ?? 0;
  if (n < used) throw new HttpError(409, `Something is planned on Day ${used}. Move it first.`);
  db.prepare("UPDATE trips SET draft_days = ? WHERE id = ?").run(n, on.trip.id);
}

/** The whole trip, for everyone, with all that's on it. Only a planner can, and there's no getting it back. */
export function removeTrip(db: DB, on: Me) {
  // Everything on a trip is tied to it in the database (db.ts), so it all goes with it.
  db.prepare("DELETE FROM trips WHERE id = ?").run(planning(on).trip.id);
}

const BAD_LINK = "That link doesn't work anymore. Ask whoever is planning the trip for a new one.";
/**
 * The planner this browser already is on a trip, when a link would make it someone else. Planners have everyone's links, so one tap on a link they sent
 * would take away what they can do. They stay themselves (the owner's choice, 30 December 2026, over asking which of the two to be).
 */
function plannerHere(db: DB, key: string | undefined, tripId: string, personId = ""): string | null {
  const p = key && (db.prepare("SELECT p.id, p.name, p.planner FROM places x JOIN people p ON p.id = x.person_id WHERE x.key_hash = ? AND x.trip_id = ?").get(sha256(key), tripId) as { id: string; name: string; planner: number } | undefined);
  return p && p.planner && p.id !== personId ? p.name : null;
}
/** Which trip a link opened. When it was opened by a planner who stays themselves: whose link it is ("" for the group's), and who they are. */
export interface Opened { id: string; still?: { link: string; you: string } }
/** Someone's own link signs them in, on as many phones and computers as they open it on. */
export function enter(db: DB, key: string, b: Body, at: string): Opened {
  const p = typeof b.token === "string" ? (db.prepare("SELECT * FROM people WHERE token = ?").get(b.token) as PersonRow | undefined) : undefined;
  if (!p) throw new HttpError(404, BAD_LINK);
  const you = plannerHere(db, key, p.trip_id, p.id);
  if (you) return { id: p.trip_id, still: { link: p.name, you } };
  remember(db, key, p.trip_id, p.id, at);
  return { id: p.trip_id };
}
const byGroupLink = (db: DB, token: unknown) => {
  const t = typeof token === "string" ? (db.prepare("SELECT * FROM trips WHERE token = ?").get(token) as TripRow | undefined) : undefined;
  if (!t) throw new HttpError(404, BAD_LINK);
  return t;
};
/** What the group's link shows before someone says who they are. Planners aren't offered: that takes their own link. */
export function lookAtGroupLink(db: DB, key: string | undefined, b: Body) {
  const t = byGroupLink(db, b.token);
  const you = plannerHere(db, key, t.id);
  return { ...(you && { opened: { id: t.id, still: { link: "", you } } satisfies Opened }), title: t.title, scene: t.scene, startsOn: t.starts_on || null, endsOn: t.ends_on || null, people: everyoneOf(db, t.id).filter((p) => !p.planner && !p.off_at).map(({ id, name, color }) => ({ id, name, color })) };
}
export function joinByGroupLink(db: DB, key: string, b: Body, at: string): Opened {
  const t = byGroupLink(db, b.token);
  const p = everyoneOf(db, t.id).find((x) => x.id === b.personId);
  if (!p || p.planner || p.off_at) throw new HttpError(403, "Open the link that was sent just to you.");
  const you = plannerHere(db, key, t.id);
  if (you) return { id: t.id, still: { link: "", you } };
  remember(db, key, t.id, p.id, at);
  return { id: t.id };
}
/** Two people sharing one computer: the browser says who's using it now. Never into a planner's place. */
export function switchTo(db: DB, key: string, on: Me, b: Body, at: string) {
  const p = on.people.find((x) => x.id === b.personId);
  if (!p || p.planner) throw new HttpError(403, "Open the link that was sent just to them.");
  if (on.me.planner) throw new HttpError(403, "You're planning this trip, so it stays open as you here.");
  remember(db, key, on.trip.id, p.id, at);
}

export function addPerson(db: DB, on: Me, b: Body) {
  if (on.people.length >= 30) throw new HttpError(400, "A trip can have up to 30 people.");
  const used = on.people.map((p) => p.color);
  const free = [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !used.includes(c)) ?? on.people.length;
  insertPerson(db, on.trip.id, nameOf(b.name, [...on.people, ...on.off]), free, false);
}
/** Which of the trip's days someone is there for. The first and last day are stored as null, so they follow the trip. */
export function setDays(db: DB, on: Me, p: PersonRow, b: Body) {
  const { starts_on: from, ends_on: to } = on.trip;
  if (!from || !to) throw new HttpError(409, "Pick the trip's dates first.");
  const pick = (key: "arrives" | "leaves", label: string) => {
    const v = key in b ? day(b[key], label) : p[key];
    if (v && (v < from || v > to)) throw new HttpError(400, `${label} has to be one of the trip's days.`);
    return v;
  };
  const arrives = pick("arrives", "The first day"), leaves = pick("leaves", "The last day");
  if (arrives && leaves && arrives > leaves) throw new HttpError(400, "The last day can't be before the first day.");
  db.prepare("UPDATE people SET arrives = ?, leaves = ? WHERE id = ?").run(arrives === from ? null : arrives, leaves === to ? null : leaves, p.id);
}
export const personIn = (on: Me, id: string) => {
  const p = on.people.find((x) => x.id === id);
  if (!p) throw new HttpError(404, "They aren't on this trip anymore.");
  return p;
};
export function changePerson(db: DB, on: Me, id: string, b: Body, at: string) {
  const p = personIn(on, id);
  if (p.id !== on.me.id) planning(on);
  if ("app" in b) {
    planning(on);
    const app = oneOf(b.app, USES_APP, "Whether they use the app");
    if (app !== "yes" && p.planner) throw new HttpError(409, `${p.name} is planning the trip, so they use the app.`);
    db.prepare("UPDATE people SET app = ? WHERE id = ?").run(app, id);
    p.app = app;
  }
  if ("name" in b) db.prepare("UPDATE people SET name = ? WHERE id = ?").run(nameOf(b.name, [...on.people, ...on.off], id), id);
  if ("color" in b) db.prepare("UPDATE people SET color = ? WHERE id = ?").run(whole(b.color, "The color", 7) ?? 0, id);
  if ("phone" in b) setNumber(db, on, p, number(b.phone), at);
  if ("home" in b) {
    if (p.id !== on.me.id) throw new HttpError(403, "Only they can say where they're leaving from.");
    db.prepare("UPDATE people SET home = ? WHERE id = ?").run(text(b.home, "Where you're leaving from", 200), id);
  }
  if ("alerts" in b) {
    if (p.id !== on.me.id) throw new HttpError(403, "Only they can change which emails they get.");
    db.prepare("UPDATE people SET no_alerts = ? WHERE id = ?").run(yes(b.alerts) ? 0 : 1, id);
  }
  if ("daily" in b) {
    if (p.id !== on.me.id) throw new HttpError(403, "Only they can change which emails they get.");
    db.prepare("UPDATE people SET no_daily = ? WHERE id = ?").run(yes(b.daily) ? 0 : 1, id);
  }
  if ("arrives" in b || "leaves" in b) setDays(db, on, p, b);
  if ("wants" in b) setWants(db, on, p, (b.wants ?? {}) as Body);
  else if ("spend" in b) setSpend(db, on, p, b.spend);
  if ("shownIn" in b) {
    if (p.id !== on.me.id) throw new HttpError(403, "Everyone picks the currency they see the total in for themselves.");
    db.prepare("UPDATE people SET shown_in = ? WHERE id = ?").run(oneOf(b.shownIn, CURRENCIES, "The currency"), id);
  }
  if ("planner" in b) {
    planning(on);
    if (!yes(b.planner) && !on.people.some((x) => x.planner && x.id !== id)) throw new HttpError(400, "Somebody has to be planning the trip. Pick another person first.");
    // Planning is done in the app.
    db.prepare("UPDATE people SET planner = ?, app = CASE WHEN ? THEN 'yes' ELSE app END WHERE id = ?").run(yes(b.planner) ? 1 : 0, yes(b.planner) ? 1 : 0, id);
  }
}
/**
 * Everyone can see it once it's there (the owner's choice, 31 December 2026, over only planners seeing everyone's). A planner can put in somebody
 * else's, who's told and can change it or take it off (over only people adding their own), but not over one that person gave themselves.
 */
function setNumber(db: DB, on: Me, p: PersonRow, phone: string, at: string) {
  const mine = p.id === on.me.id;
  if (phone === p.phone) return;
  if (!mine && p.phone && !p.phone_at) throw new HttpError(409, `${p.name} added their own number, so only ${p.name} can change it.`);
  const put = !mine && phone;
  db.prepare("UPDATE people SET phone = ?, phone_by = ?, phone_at = ? WHERE id = ?").run(phone, put ? on.me.id : null, put ? at : null, p.id);
}
/** Only your own, planners too: whoever changes it says where other people's money goes. */
export function setPay(db: DB, on: Me, b: Body) {
  const pay: PayWays = {};
  for (const k of PAY_KINDS) {
    const handle = HANDLES[k];
    const v = text(b[k], PAY_NAMES[k], 100).replace(handle ? /^[@$]+/ : /^$/, "");
    if (!v) continue;
    if (handle && !handle.test(v)) throw new HttpError(400, `Type just your ${PAY_NAMES[k]} name, without spaces or a web address.`);
    pay[k] = v;
  }
  db.prepare("UPDATE people SET pay = ? WHERE id = ?").run(Object.keys(pay).length ? JSON.stringify(pay) : null, on.me.id);
}
/** Keeps planners from each sending the same link. Nothing can tell whether a message went out, so it can be taken back. */
export function markLinkSent(db: DB, on: Me, id: string, b: Body, at: string) {
  personIn(planning(on), id);
  db.prepare("UPDATE people SET link_sent_at = ? WHERE id = ?").run(yes(b.sent) ? at : null, id);
}
/** The old link stops working, and so does every phone and computer that used it. Your own stays signed in here. */
export function freshLink(db: DB, key: string, on: Me, id: string) {
  personIn(planning(on), id);
  tx(db, () => {
    db.prepare("UPDATE people SET token = ?, calendar = NULL, inbox = NULL, inbox_was = NULL, link_sent_at = NULL WHERE id = ?").run(newToken(), id);
    const mine = id === on.me.id, hash = sha256(key);
    db.prepare("DELETE FROM devices WHERE person_id = ? AND key_hash != ?").run(id, mine ? hash : "");
    // Whoever had the old link could have added an email of their own, so for anyone else that goes too.
    if (mine) db.prepare("DELETE FROM sessions WHERE account_id = ? AND key_hash != ?").run(on.person.account_id, hash);
    else db.prepare("UPDATE people SET account_id = NULL WHERE id = ?").run(id);
  });
}

export const costsOf = (db: DB, tripId: string): Cost[] =>
  (db.prepare("SELECT * FROM costs WHERE trip_id = ? ORDER BY rowid DESC").all(tripId) as unknown as { id: string; title: string; cents: number; currency: Currency; paid_by: string; split: string; amounts: string; payback: number; added_by: string | null; stay_id: string | null; pet_fee: number }[]).map((c) => ({
    id: c.id, title: c.title, cents: c.cents, currency: c.currency, paidBy: c.paid_by, split: JSON.parse(c.split), amounts: JSON.parse(c.amounts), payback: !!c.payback, addedBy: c.added_by, stayId: c.stay_id, petFee: !!c.pet_fee }));

export function itemsOf(db: DB, tripId: string): Omit<Item, "talk">[] {
  const who = db.prepare("SELECT ip.* FROM item_people ip JOIN items i ON i.id = ip.item_id WHERE i.trip_id = ? ORDER BY ip.rowid").all(tripId) as { item_id: string; person_id: string; coming: number }[];
  const rows = db.prepare("SELECT * FROM items WHERE trip_id = ? ORDER BY day IS NULL, day, draft_day, at IS NULL, at, rowid").all(tripId) as unknown as (Omit<Item, "talk" | "draftDay" | "driveMinutes" | "addedBy" | "in" | "out" | "book" | "bookBy" | "bookerSeen" | "cant" | "from" | "to" | "flightNumber" | "daysLater" | "lastDay" | "pets" | "drop"> & { pets: string; lat: number | null; lng: number | null; last_day: string | null; from_place: string; to_place: string; flight_number: string; days_later: number; draft_day: number | null; drive_minutes: number | null; added_by: string | null; book: number; book_by: string | null; booker_seen: number; cant: string | null })[];
  return inOrder(rows.map((r) => ({
    id: r.id, kind: r.kind, activity: r.activity, title: r.title, day: r.day, draftDay: r.draft_day, at: r.at, until: r.until, place: r.place, note: r.note, url: r.url, confirmation: r.confirmation, phone: r.phone,
    lastDay: r.last_day, pets: JSON.parse(r.pets), from: r.from_place, to: r.to_place, airline: r.airline, flightNumber: r.flight_number, daysLater: r.days_later,
    // What was said about it on a day doesn't follow it back to the ideas.
    status: isIdea({ day: r.day, draftDay: r.draft_day }) ? "firm" : r.status, driveMinutes: r.drive_minutes, addedBy: r.added_by, book: !!r.book, bookBy: r.book_by, booker: r.booker, bookerSeen: !!r.booker_seen, cant: r.cant ? JSON.parse(r.cant) : null,
    in: who.filter((w) => w.item_id === r.id && w.coming).map((w) => w.person_id),
    out: who.filter((w) => w.item_id === r.id && !w.coming).map((w) => w.person_id),
    ...(r.lat != null && r.lng != null ? { drop: { lat: r.lat, lng: r.lng, name: r.place || r.to_place } } : {}),
  })));
}

/** Who put somebody's number in for them, or null when it's their own. */
export const phoneBy = (p: Pick<PersonRow, "phone_by" | "phone_at">): PhoneBy | null => (p.phone_at ? { by: p.phone_by, at: p.phone_at } : null);

/**
 * Everything one person may see of a trip. THE RULES, each with a case in server/test/visibility.test.ts: what someone
 * wants and what they answered go to them and the planners, so they can be honest; a house still being filled in goes
 * only to planners; links go only to planners; someone's own packing and souvenirs go only to them, as does whether they've packed theirs of what everyone brings; and how others answered a
 * question waits until you have, and what's said about a place until you've answered all of it (comments.ts). An answer a
 * planner gave for someone says so to everyone who's sent it, and isn't that person's own: it opens neither of those for them.
 * Everyone sees who has which job, and only that person and the planners whether they've seen it. Why somebody can't do one goes to the planners.
 * People's phone numbers and a place's go to everyone who's coming, and to nobody who isn't anymore. Which planner put somebody's in goes to that person and the planners.
 * Where somebody sets out from, and when to leave there, goes to them alone: not to planners, Claude or the group's text (`withoutHome`, shared/leaving.ts).
 * A ticket for one person goes to them, whoever added it and the planners (`mayOpen`, shared/tickets.ts), and which currency someone sees goes to them.
 * Someone who isn't coming anymore only gets what they owe (`offView`), and nothing they said or were down for counts for anyone else.
 */
export function tripView(db: DB, on: Me): TripView {
  if (on.person.off_at) return offView(db, on);
  const { trip, me, people } = on;
  const coming = new Set(people.map((p) => p.id));
  const sees = (id: string) => me.planner || id === me.id;
  const talk = talkOf(db, on), pets = petsOf(db, trip.id);
  // Everyone's answers, until the last line leaves out what this person isn't sent.
  const all = staysOf(db, trip.id).filter((s) => s.facts.shown || me.planner).map(({ id, facts }) => {
    const rooms = roomsOf(db, id);
    const photos = photosOf(db, id), there = { facts, rooms, photos, people, pets };
    const keyFor = (person: string, part: Part) => partKey(part, there, person);
    const petPeople = petPeopleAt(facts, people, pets);
    const given = (db.prepare("SELECT person_id, part, answer, note, seen_key, by FROM answers WHERE stay_id = ? ORDER BY rowid").all(id) as { person_id: string; part: Part; answer: Answer; note: string; seen_key: string; by: string | null }[]).filter((a) => coming.has(a.person_id));
    const answers = given.map((a) => ({ personId: a.person_id, part: a.part, answer: a.answer, note: a.note, stale: !stillTrue(a.seen_key, a.part, there, a.person_id), by: a.by }));
    const openTo = (person: string) => openParts(partsFor({ petPeople }, person), answers.filter((a) => a.personId === person));
    const forOthers = me.planner && facts.shown ? people.filter((p) => p.id !== me.id && isAsked(p) && staysHere(facts, p) && openTo(p.id).length) : [];
    return {
      ...facts, id, rooms, photos, answers, petPeople,
      talk: talk(id, mayTalk({ ...facts, answers, petPeople }, on.person)),
      keys: Object.fromEntries(partsFor({ petPeople }, me.id).map((p) => [p, keyFor(me.id, p)])),
      ...(me.planner ? { keysFor: Object.fromEntries(forOthers.map((p) => [p.id, Object.fromEntries(openTo(p.id).map((part) => [part, keyFor(p.id, part)]))])) } : {}),
      ...(isHotel(facts) ? { whole: pageKey(partsFor({ petPeople }, me.id), there, me.id), ...(me.planner ? { wholeFor: Object.fromEntries(forOthers.map((p) => [p.id, pageKey(openTo(p.id), there, p.id)])) } : {}) } : {}),
    };
  });
  const counted = new Set(people.filter(isAsked).map((p) => p.id));
  const votes = (db.prepare("SELECT v.question_id, v.person_id, v.option, v.by FROM votes v JOIN questions q ON q.id = v.question_id WHERE q.trip_id = ? ORDER BY v.rowid").all(trip.id) as { question_id: string; person_id: string; option: number; by: string | null }[]).filter((v) => counted.has(v.person_id));
  const questions = (db.prepare("SELECT * FROM questions WHERE trip_id = ? ORDER BY rowid").all(trip.id) as { id: string; title: string; options: string; answer_by: string | null; settled: number | null }[]).map((q) => {
    const here = votes.filter((v) => v.question_id === q.id);
    const given = here.find((v) => v.person_id === me.id);
    const mine = given && !given.by ? given.option : null;
    const open = mine != null || q.settled != null;
    return { id: q.id, title: q.title, options: JSON.parse(q.options) as string[], answerBy: q.answer_by, settled: q.settled, mine, answered: here.length,
      forYou: given?.by ? { by: given.by, option: given.option } : null,
      votes: open ? here.map((v) => ({ personId: v.person_id, option: v.option, by: v.by })) : null,
      ...(me.planner ? { said: here.map((v) => ({ personId: v.person_id, by: v.by, option: open || v.by === me.id ? v.option : null })) } : {}) };
  });
  const unanswered = (id: string) => (!counted.has(id) ? [] : questions).filter((q) => q.settled == null && !votes.some((v) => v.question_id === q.id && v.person_id === id)).length;
  const dates = datesOf(db, on);
  const items = itemsOf(db, trip.id).map(({ bookerSeen, cant, ...i }): Item => ({ ...i, ...(me.planner || i.booker === me.id ? { bookerSeen } : {}), ...(me.planner ? { cant } : {}), ...whoIsIn(i, coming), talk: talk(i.id, true), ...(isTaxi(i.kind) ? { drop: dropOf(i, i.drop ?? null, { stays: all }, airportIn) } : {}) }));
  const choosing = choosingPlaces({ startsOn: trip.starts_on || null, endsOn: trip.ends_on || null, stays: all, items, people });
  const packedOwn = new Set((db.prepare("SELECT packing_id FROM packed_own WHERE person_id = ?").all(on.preview ? null : me.id) as { packing_id: string }[]).map((p) => p.packing_id));
  const packing = (db.prepare("SELECT * FROM packing WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?) ORDER BY rowid").all(trip.id, on.preview ? null : me.id) as { id: string; title: string; owner_id: string | null; brought_by: string | null; left_by: string | null; buy: number; packed: number; everyone: number }[]).map((p) => ({
    id: p.id, title: p.title, mine: !!p.owner_id, buy: !!p.buy, everyone: !!p.everyone, broughtBy: p.brought_by, leftBy: p.left_by, packed: p.everyone ? packedOwn.has(p.id) : !!p.packed }));
  const view: TripView = {
    id: trip.id, title: trip.title, scene: trip.scene, photo: tripPhotoOf(db, trip.id), startsOn: trip.starts_on || null, endsOn: trip.ends_on || null, dates, timeZone: trip.time_zone, currencies: JSON.parse(trip.currencies), timeChanges: JSON.parse(trip.time_changes) as TimeChange[], notes: trip.notes, stops: stopsOf(db, trip.id), dayNotes: dayNotesOf(db, trip.id), me: me.id, signedIn: !!on.person.account_id && on.account?.id === on.person.account_id,
    people: people.map((p): Person => ({ id: p.id, name: p.name, purse: p.purse, color: p.color, planner: !!p.planner, joined: !!p.joined_at, app: p.app, pay: p.pay ? JSON.parse(p.pay) : {}, phone: p.phone, ...(sees(p.id) ? { phoneBy: phoneBy(p) } : {}), arrives: p.arrives, leaves: p.leaves, email: sees(p.id) ? p.email : null, ready: isReady({ ...p, wants: wantsOf(p) }, all, unanswered(p.id), datesLeft({ dates, me: "" }, p).length, choosing, { startsOn: trip.starts_on || null, today: dayKey(new Date()) }), wants: sees(p.id) ? wantsOf(p) : null, wantsBy: sees(p.id) ? p.wants_by : null, ...(sees(p.id) ? { leaving: p.leaving } : {}), ...(me.planner ? { unanswered: unanswered(p.id), token: p.token, linkSent: p.link_sent_at, kept: isPartOfIt(db, p.id) } : {}) })),
    off: on.off.map((p) => ({ id: p.id, name: p.name, color: p.color, pay: p.pay ? JSON.parse(p.pay) : {} })), pets,
    stays: all.map((s) => ({ ...s, answers: s.answers.filter((a) => sees(a.personId)) })), items, questions, travel: travelOf(db, trip.id), cars: carsOf(db, trip.id), taxis: taxisOf(db, trip.id), packing, jobs: jobsFor(db, on), souvenirs: souvenirsOf(db, trip.id, on.preview ? "" : me.id), costs: costsOf(db, trip.id), planned: plannedOf(db, on), sent: sentOf(db, on),
    draftDays: trip.starts_on ? 0 : Math.max(trip.draft_days, ...items.map((i) => i.draftDay ?? 0)),
    ...(me.planner ? { token: trip.token, news: newsFor(db, on, all, dates), alerts: !on.person.no_alerts } : {}),
    daily: !on.person.no_daily, mine: on.preview ? { todos: [], connected: false, project: null, links: {} } : mineOf(db, me.id), calendar: on.preview ? null : on.person.calendar, home: on.preview ? undefined : on.person.home, shownIn: on.preview ? null : on.person.shown_in, ...(on.preview ? { preview: true } : {}), tickets: ticketsOf(db, on, new Set(all.map((s) => s.id))),
  };
  // Worked out from what this person is sent, so a place only planners see isn't in anyone else's.
  const { leaves, warnings, unsure, homeLost, zones } = checksNow(db, view, new Date()), fine = me.planner ? fineOn(db, trip.id) : null;
  return { ...view, leaves, homeLost, zones, ...(fine ? { warnings: warnings.filter((w) => !fine.has(w.key)), unsure } : {}), changes: newFor(db, on, view) };
}
/** Takes something that looked like a mistake off every planner's list. */
export function sayFine(db: DB, on: Me, b: Body) {
  const w = tripView(db, on).warnings?.find((x) => x.key === b.key);
  if (!w) throw new HttpError(404, "That isn't on the list anymore.");
  db.prepare("INSERT INTO fine (trip_id, key) VALUES (?, ?)").run(on.trip.id, w.key);
}
/** What looks like a mistake about something that isn't saved yet: saved, looked at and put back. */
export async function checkItem(db: DB, on: Me, id: string | null, b: Body, look: (view: TripView) => Promise<void>): Promise<Pick<TripView, "warnings" | "unsure">> {
  const undo = {};
  let at = "", view: TripView | null = null;
  try {
    tx(db, () => { at = saveItem(db, on, id, b); if (!id && Array.isArray(b.who)) for (const person of b.who) setComing(db, on, at, { person, coming: true }); view = tripView(db, on); throw undo; });
  } catch (e) { if (e !== undo) throw e; }
  await look(view!);
  const { warnings, unsure } = checksNow(db, view!, new Date()), fine = fineOn(db, on.trip.id);
  return { warnings: warnings.filter((w) => w.items.includes(at) && !fine.has(w.key)), unsure: at in unsure ? { [at]: unsure[at]! } : {} };
}

/** Anyone can add an idea and change their own. Only a planner puts something on a day, or changes what's on one. */
export function saveItem(db: DB, on: Me, id: string | null, b: Body): string {
  const old = id ? itemsOf(db, on.trip.id).find((i) => i.id === id) : undefined;
  if (id && !old) throw new HttpError(404, "That isn't here anymore.");
  // A taxi or rideshare has rules of its own: it isn't only planners who get themselves to the airport.
  if (isTaxi(old?.kind ?? "do") || b.kind === "taxi") {
    if (old && "kind" in b && b.kind !== old.kind) throw new HttpError(400, isTaxi(old.kind) ? "A ride can't become something else. Take it off the plan, then add the other." : "Add the ride as something new.");
    return saveRide(db, on, id, b);
  }
  const on_ = day("day" in b ? b.day : old?.day, "The day");
  // A date takes it off the draft. A page from before there was a draft sends no draftDay, so it stays where it was.
  const draft = on_ ? null : "draftDay" in b ? whole(b.draftDay, "The day of the draft", 90) || null : (old?.draftDay ?? null);
  if (draft && on.trip.starts_on) throw new HttpError(400, "The dates are picked, so put it on a date.");
  const placed = !!on_ || !!draft, was = !!old && !isIdea(old);
  if (!on.me.planner && ((old && old.addedBy !== on.me.id) || was || placed)) throw new HttpError(403, placed || was ? "Only someone planning the trip can change the days." : "Only the person who added this can change it.");
  if (on_ && !on.trip.starts_on) throw new HttpError(400, "Pick the trip's dates before putting something on a day.");
  if (on_ && (on_ < on.trip.starts_on || on_ > on.trip.ends_on)) throw new HttpError(400, "That day isn't part of the trip.");
  const v = <K extends Exclude<keyof Item, "talk">>(k: K) => (k in b ? b[k] : old?.[k]);
  const at = clock(v("at"), "The time");
  const until = clock(v("until"), "The time it ends");
  if (until && !at) throw new HttpError(400, "Say when it starts too.");
  const book = yes(v("book"));
  if (book && !on.me.planner) throw new HttpError(403, "Only someone planning the trip can say what needs booking.");
  const bookBy = book ? day(v("bookBy"), "The day to book it by") : null;
  // Only checked when one of the two changes, so an older plan can still be edited.
  if (bookBy && on_ && bookBy > on_ && (bookBy !== old?.bookBy || on_ !== old?.day)) throw new HttpError(400, "The day to book it by is after the day it's on.");
  const status = oneOf(v("status") ?? "firm", STATUSES, "How firm it is");
  if (!placed && b.status !== undefined && status !== "firm") throw new HttpError(400, "Only something on a day can be optional or skipped. Put it on a day first.");
  // An idea that was on the plan keeps its times.
  const timed = placed || !!old?.at;
  const kind = oneOf(v("kind") ?? "do", ITEM_KINDS, "What it is");
  const travelling = isTravel(kind);
  if (kind !== "do" && b.activity) throw new HttpError(400, "Only an activity's icon can be picked. Everything else has its own.");
  const activity = kind === "do" && v("activity") ? oneOf(v("activity"), ACTIVITIES, "The icon") : null;
  // Said rather than dropped. What a flight or a train had goes when it becomes something else.
  if (!travelling && (["from", "to", "airline", "flightNumber", "daysLater"] as const).some((k) => b[k])) throw new HttpError(400, "Only a flight, train, bus or boat has a from, a to, a company, a number or a later day it arrives.");
  const flight = <K extends "from" | "to" | "airline" | "flightNumber">(k: K, what: string, max: number) => (travelling ? text(v(k), what, max) : "");
  // A page from before flights said which day sends none: earlier on the clock than it left meant the next day.
  const later = !travelling ? 0 : (whole(v("daysLater") ?? (at && until && until <= at ? 1 : 0), "The days until it arrives", MOST_DAYS_LATER) ?? 0);
  // Travel says the day it arrives instead.
  if (travelling && b.lastDay) throw new HttpError(400, "A flight, train, bus or boat says how many days later it arrives, not a last day.");
  let lastDay: string | null = null;
  if (!travelling && "lastDay" in b) {
    lastDay = day(b.lastDay, "The last day");
    if (lastDay && !on_) throw new HttpError(400, "A last day needs the day it starts.");
    if (lastDay && on_ && lastDay < on_) throw new HttpError(400, "The last day is before it starts.");
    if (lastDay && lastDay > on.trip.ends_on) throw new HttpError(400, "That last day isn't part of the trip.");
  } else if (!travelling && on_ && old?.day && old.lastDay) {
    // Moved by something that didn't say, such as a page from before: it runs as many days as it did.
    lastDay = addDays(on_, daysBetween(old.day, old.lastDay).length - 1);
    if (lastDay > on.trip.ends_on) lastDay = on.trip.ends_on;
  }
  if (lastDay && lastDay === on_) lastDay = null;
  const row = [kind, text(v("title"), "What it is", 100, true), on_, timed ? at : null, timed ? until : null, text(v("place"), "Where it is", 200), text(v("note"), "The note", 600), link(v("url")), text(v("confirmation"), "The confirmation number", 60), number(v("phone")), whole(v("driveMinutes"), "The driving time", 1440), book ? 1 : 0, bookBy, draft, placed ? status : "firm", flight("from", "Where it's from", 60), flight("to", "Where it's to", 60), flight("airline", "The company", 60), flight("flightNumber", "The number", 20), later, lastDay, activity, JSON.stringify(cleanPets(db, on.trip.id, old?.pets, b.pets))] as const;
  if (id) {
    tx(db, () => {
      db.prepare("UPDATE items SET kind = ?, title = ?, day = ?, at = ?, until = ?, place = ?, note = ?, url = ?, confirmation = ?, phone = ?, drive_minutes = ?, book = ?, book_by = ?, draft_day = ?, status = ?, from_place = ?, to_place = ?, airline = ?, flight_number = ?, days_later = ?, last_day = ?, activity = ?, pets = ? WHERE id = ?").run(...row, id);
      // Once it's booked, nobody is still booking it.
      if (!book) db.prepare("UPDATE items SET booker = NULL, cant = NULL WHERE id = ?").run(id);
    });
    return id;
  }
  const made = newId();
  tx(db, () => {
    db.prepare("INSERT INTO items (kind, title, day, at, until, place, note, url, confirmation, phone, drive_minutes, book, book_by, draft_day, status, from_place, to_place, airline, flight_number, days_later, last_day, activity, pets, id, trip_id, added_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...row, made, on.trip.id, on.me.id);
    // Whoever suggests something wants to do it.
    if (!placed) db.prepare("INSERT INTO item_people (item_id, person_id, coming) VALUES (?, ?, 1)").run(made, on.me.id);
  });
  return made;
}
export const itemIn = (db: DB, on: Me, id: string) => {
  const i = db.prepare("SELECT id, kind, added_by, day, draft_day AS draftDay, status FROM items WHERE id = ? AND trip_id = ?").get(id, on.trip.id) as { id: string; kind: Item["kind"]; added_by: string | null; day: string | null; draftDay: number | null; status: Item["status"] } | undefined;
  if (!i) throw new HttpError(404, "That isn't here anymore.");
  return i;
};
export function removeItem(db: DB, on: Me, id: string) {
  const i = itemIn(db, on, id);
  const ride = isTaxi(i.kind) && itemsOf(db, on.trip.id).find((x) => x.id === id);
  if (ride ? !mayChangeRide(ride, on.me.id, on.me.planner) : !on.me.planner && (i.added_by !== on.me.id || !isIdea(i))) throw new HttpError(403, ride ? "Only the people in this ride, whoever added it and someone planning the trip can take it off." : "Only someone planning the trip can take that off.");
  db.prepare("DELETE FROM items WHERE id = ?").run(id);
}
/** In, out, or neither again (null). Your own, unless a planner is saying it for someone who told them. */
export function setComing(db: DB, on: Me, id: string, b: Body) {
  itemIn(db, on, id);
  const who = b.person === undefined ? on.me.id : personIn(on, b.person as string).id;
  if (who !== on.me.id) planning(on);
  if (b.coming !== true) keepsSomeone(db, on, id, who);
  if (b.coming == null) db.prepare("DELETE FROM item_people WHERE item_id = ? AND person_id = ?").run(id, who);
  else db.prepare("INSERT INTO item_people (item_id, person_id, coming) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET coming = excluded.coming").run(id, who, yes(b.coming) ? 1 : 0);
}

export function askQuestion(db: DB, on: Me, b: Body, at: string): string {
  planning(on);
  const options = (Array.isArray(b.options) ? b.options : []).map((o) => text(o, "Each choice", 80)).filter(Boolean);
  if (options.length < 2 || options.length > 6) throw new HttpError(400, "Give two to six choices.");
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw new HttpError(400, "Two of the choices are the same.");
  const id = newId();
  db.prepare("INSERT INTO questions (id, trip_id, title, options, answer_by) VALUES (?, ?, ?, ?, ?)").run(id, on.trip.id, text(b.title, "The question", 140, true), JSON.stringify(options), notPast(day(b.answerBy, "The day to answer by"), at, "The day to answer by"));
  return id;
}
const questionIn = (db: DB, on: Me, id: string) => {
  const q = db.prepare("SELECT id, options, settled FROM questions WHERE id = ? AND trip_id = ?").get(id, on.trip.id) as { id: string; options: string; settled: number | null } | undefined;
  if (!q) throw new HttpError(404, "That question isn't here anymore.");
  return { ...q, count: (JSON.parse(q.options) as string[]).length };
};
const pick = (v: unknown, count: number) => {
  const n = whole(v, "Your choice", count - 1);
  if (n == null) throw new HttpError(400, "Pick one of the choices.");
  return n;
};
export function vote(db: DB, on: Me, id: string, b: Body) {
  const q = questionIn(db, on, id);
  if (q.settled != null) throw new HttpError(409, "This one has been decided.");
  const option = pick(b.option, q.count), whose = answeringFor(db, on, b);
  if (!db.prepare("INSERT INTO votes (question_id, person_id, option, by) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET option = excluded.option, by = excluded.by WHERE excluded.by IS NULL OR votes.by IS NOT NULL").run(id, whose.person.id, option, whose.by).changes) throw theyAnswered(whose);
}
export function settleQuestion(db: DB, on: Me, id: string, b: Body) {
  planning(on);
  const q = questionIn(db, on, id);
  db.prepare("UPDATE questions SET settled = ? WHERE id = ?").run(b.option == null ? null : pick(b.option, q.count), id);
}
export function removeQuestion(db: DB, on: Me, id: string) {
  planning(on);
  questionIn(db, on, id);
  db.prepare("DELETE FROM questions WHERE id = ?").run(id);
}

const stayTalk = (db: DB, on: Me, stayId: string) => {
  const s = tripView(db, on).stays.find((x) => x.id === stayId);
  if (!s) throw new HttpError(404, "That place isn't here anymore.");
  return s;
};
const thingIn = (db: DB, on: Me, b: Body): Thing => {
  if (typeof b.itemId === "string") return { itemId: itemIn(db, on, b.itemId).id };
  const s = stayTalk(db, on, String(b.stayId ?? ""));
  if (!s.shown) throw new HttpError(409, "Only planners see this place. Show it to everyone first.");
  if (!s.talk.comments) throw new HttpError(403, "Answer all of its parts first. Then you can read and add comments.");
  return { stayId: s.id };
};
export const comment = (db: DB, on: Me, b: Body, at: string): string => addComment(db, on, thingIn(db, on, b), b, at);
export const uncomment = (db: DB, on: Me, id: string) => removeComment(db, on, id, (stayId) => !!stayTalk(db, on, stayId).talk.comments);
export const seeComments = sawComments;

/** A device names what it adds, so sending the same thing twice on a bad signal adds it once. Null when it's already here. */
function named(db: DB, table: "packing" | "costs", id: unknown): string | null {
  if (typeof id !== "string" || !/^[\w-]{12}$/.test(id)) return newId();
  return db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) ? null : id;
}
export function addPacking(db: DB, on: Me, b: Body): string | null {
  const n = (db.prepare("SELECT COUNT(*) AS n FROM packing WHERE trip_id = ?").get(on.trip.id) as { n: number }).n;
  if (n >= 1000) throw new HttpError(400, "The packing list is full.");
  const id = named(db, "packing", b.id);
  if (id) db.prepare("INSERT INTO packing (id, trip_id, title, owner_id, buy, everyone) VALUES (?, ?, ?, ?, ?, ?)").run(id, on.trip.id, text(b.title, "What to bring", 80, true), yes(b.mine) ? on.me.id : null, yes(b.buy) && !yes(b.mine) ? 1 : 0, yes(b.everyone) && !yes(b.mine) && !yes(b.buy) ? 1 : 0);
  return id;
}
const packIn = (db: DB, on: Me, id: string) => {
  const p = db.prepare("SELECT id, brought_by, owner_id, buy, everyone FROM packing WHERE id = ? AND trip_id = ? AND (owner_id IS NULL OR owner_id = ?)").get(id, on.trip.id, on.me.id) as { id: string; brought_by: string | null; owner_id: string | null; buy: number; everyone: number } | undefined;
  if (!p) throw new HttpError(404, "That isn't on the list anymore.");
  return p;
};
export function changePacking(db: DB, on: Me, id: string, b: Body) {
  const p = packIn(db, on, id);
  const group = !p.owner_id && !p.buy;
  // Between one for the group and everyone's own. Nobody is down for it after, and nothing is checked off.
  if ("everyone" in b && group && yes(b.everyone) !== !!p.everyone) {
    p.everyone = yes(b.everyone) ? 1 : 0;
    p.brought_by = null;
    db.prepare("UPDATE packing SET everyone = ?, brought_by = NULL, left_by = NULL, packed = 0 WHERE id = ?").run(p.everyone, id);
    db.prepare("DELETE FROM packed_own WHERE packing_id = ?").run(id);
  }
  if ("bring" in b && group) {
    if (p.everyone) throw new HttpError(409, "Everyone brings their own of that.");
    // Yours, unless a planner is saying it for someone who told them.
    const who = b.person === undefined ? on.me.id : personIn(on, b.person as string).id;
    if (who !== on.me.id) planning(on);
    if (p.brought_by && p.brought_by !== on.me.id && !on.me.planner) throw new HttpError(409, `${on.people.find((x) => x.id === p.brought_by)?.name ?? "Someone"} is already bringing that.`);
    db.prepare("UPDATE packing SET brought_by = ?1, packed = 0, left_by = CASE WHEN ?1 IS NULL THEN left_by END WHERE id = ?2").run(yes(b.bring) ? who : null, id);
  }
  if ("packed" in b) {
    if (p.everyone) return void db.prepare(yes(b.packed) ? "INSERT OR IGNORE INTO packed_own (packing_id, person_id) VALUES (?, ?)" : "DELETE FROM packed_own WHERE packing_id = ? AND person_id = ?").run(id, on.me.id);
    if (group && p.brought_by !== on.me.id) throw new HttpError(403, "Only the person bringing that can check it off.");
    db.prepare("UPDATE packing SET packed = ? WHERE id = ?").run(yes(b.packed) ? 1 : 0, id);
  }
}
export function removePacking(db: DB, on: Me, id: string) {
  packIn(db, on, id);
  db.prepare("DELETE FROM packing WHERE id = ?").run(id);
}

/** Null when it's already here: sent twice, or a payback the other person marked first. */
export function saveCost(db: DB, on: Me, id: string | null, sent: Body): string | null {
  if (id) mayChangeCost(db, on, id);
  const all = costsOf(db, on.trip.id);
  // A field that isn't sent stays as it was. A page from before there were amounts sends none, and {} clears them.
  const b: Body = { ...all.find((c) => c.id === id), ...sent };
  // Someone who isn't coming can still be part of one, and one held on a phone with no signal can be from before they were taken off.
  const here = new Set([...on.people, ...on.off].map((p) => p.id));
  const back = typeof b.cents === "number" && b.cents < 0, signed = (v: unknown, what: string) => { const n = whole(back && typeof v === "number" ? -v : v, what, MOST_CENTS); return n && back ? -n : n; };
  const cents = signed(b.cents, "The amount");
  if (!cents) throw new HttpError(400, "Type how much it was.");
  const split = [...new Set(Array.isArray(b.split) ? (b.split as string[]) : [])];
  if (!split.length) throw new HttpError(400, "Pick who it was for.");
  const paidBy = b.paidBy as string;
  if (!here.has(paidBy) || split.some((p) => !here.has(p))) throw new HttpError(400, "Pick people who are on the trip.");
  const payback = yes(b.payback);
  if (payback && back) throw new HttpError(400, "Paying somebody back can't be less than nothing.");
  if (payback && (split.length !== 1 || split[0] === paidBy)) throw new HttpError(400, "Pick one other person who was paid back.");
  if (on.person.off_at && (id || !payback || ![paidBy, split[0]].includes(on.me.id))) throw new HttpError(403, "You're not coming on this trip anymore, so you can only mark what you paid back.");
  const currency = oneOf(b.currency, CURRENCIES, "The currency");
  const typed = Object.entries((b.amounts ?? {}) as Record<string, unknown>).filter(([p]) => split.includes(p) && !payback);
  const amounts = Object.fromEntries(typed.map(([p, n]) => [p, signed(n, "Each amount")!]).filter(([, n]) => n != null));
  const wrong = amountsProblem({ cents, split, amounts, currency });
  if (wrong) throw new HttpError(400, wrong);
  if (!id && payback && alreadyPaid(all, { paidBy, split, cents, currency }, pursesOf(on.people, on.me.id))) return null;
  // Money that came back isn't a payment toward a place, or it would look like there was more to pay.
  const stay = typeof b.stayId === "string" && !payback && !back ? b.stayId : null;
  if (stay && !staysOf(db, on.trip.id).some((s) => s.id === stay && s.facts.shown)) throw new HttpError(404, "That place isn't here anymore.");
  const row = [text(b.title, "What it was", 80, true), cents, currency, paidBy, JSON.stringify(split), JSON.stringify(amounts), payback ? 1 : 0, stay, stay && yes(b.petFee) ? 1 : 0] as const;
  if (id) db.prepare("UPDATE costs SET title = ?, cents = ?, currency = ?, paid_by = ?, split = ?, amounts = ?, payback = ?, stay_id = ?, pet_fee = ? WHERE id = ?").run(...row, id);
  const made = id ? null : named(db, "costs", sent.id);
  // Paying something that was planned takes it off that list, so it isn't counted in both. If it's already gone, the money was still paid.
  const planned = !id && typeof b.planned === "string" ? b.planned : null;
  if (planned) planning(on);
  // Or it was a part of it, like a deposit, and what's left is still planned.
  const left = planned && yes(b.moreToPay) ? stillPlanned(db, on, planned, cents, currency) : 0;
  if (made) tx(db, () => {
    db.prepare("INSERT INTO costs (title, cents, currency, paid_by, split, amounts, payback, stay_id, pet_fee, id, trip_id, added_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...row, made, on.trip.id, on.me.id);
    if (planned && left) db.prepare("UPDATE planned SET cents = ?, each = 0 WHERE id = ? AND trip_id = ?").run(left, planned, on.trip.id);
    else if (planned) db.prepare("DELETE FROM planned WHERE id = ? AND trip_id = ?").run(planned, on.trip.id);
  });
  return id ?? made;
}
function stillPlanned(db: DB, on: Me, id: string, paid: number, currency: Currency): number {
  const p = plannedOf(db, on).find((x) => x.id === id);
  if (!p) return 0;
  if (p.currency !== currency) throw new HttpError(400, `${p.title} is planned in ${p.currency}, so what's left of it can't be worked out. Change what's planned yourself.`);
  return leftOfPlanned(p, on.people, paid);
}
/** Who shares their money with whom, for settling up as one. Yours is yours to say, and a planner can say it for anyone. */
export function shareMoney(db: DB, on: Me, b: Body) {
  const id = personIn(on, typeof b.person === "string" ? b.person : on.me.id).id;
  if (id !== on.me.id) planning(on);
  const others = [...new Set(Array.isArray(b.with) ? (b.with as string[]) : [])].filter((x) => x !== id).map((x) => personIn(on, x).id);
  // Two or more that they shared with before keep sharing with each other. One left over is on their own.
  const had = personIn(on, id).purse, rest = had ? on.people.filter((p) => p.purse === had && p.id !== id && !others.includes(p.id)) : [];
  const keep = others.length > 0 && rest.length < 2 ? had : null, purse = others.length ? (keep ?? newId()) : null;
  if (keep) for (const p of rest) db.prepare("UPDATE people SET purse = NULL WHERE id = ?").run(p.id);
  for (const x of [id, ...others]) db.prepare("UPDATE people SET purse = ? WHERE id = ?").run(purse, x);
}
/** A cost split between other people than before, with the same total. */
export const writeSplit = (db: DB, c: Cost) => void db.prepare("UPDATE costs SET split = ?, amounts = ? WHERE id = ?").run(JSON.stringify(c.split), JSON.stringify(c.amounts), c.id);
function mayChangeCost(db: DB, on: Me, id: string) {
  const c = costsOf(db, on.trip.id).find((x) => x.id === id);
  if (!c) throw new HttpError(404, "That cost isn't here anymore.");
  if (!on.me.planner && c.addedBy !== on.me.id && c.paidBy !== on.me.id) throw new HttpError(403, "Only the person who paid can change that.");
}
export function removeCost(db: DB, on: Me, id: string) {
  mayChangeCost(db, on, id);
  db.prepare("DELETE FROM costs WHERE id = ?").run(id);
}
