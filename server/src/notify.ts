// Telling people what needs them, on phones and computers that have notifications on, and once a day by email for whoever has none. What's worth telling is
// shared/notify.ts. It's looked at every minute instead of from each change, so one place decides for the app, for Claude, and for what only the clock
// brings up: a time to leave, the day before a job is due. So the server has to be awake all the time (fly.toml).
//
// `told` is what each person has been told on each device (`how` is the device, or "email"), and what's waiting to be. Two things follow from it: nothing is
// said twice, and what was there before a device had them on isn't said there at all.
import { type DB } from "./db.ts";
import { type Mail, needMail } from "./mail.ts";
import { deliver, type Device, everyDevice, isPushed, type Sender } from "./push.ts";
import { type Me, onTripFor, tripView } from "./trips.ts";
import { HttpError } from "./errors.ts";
import { addDays, nowIn, tripNow } from "../../shared/dates.ts";
import { isNight, type Need, needRows, needsOf, type Notice, noticesFor, together } from "../../shared/notify.ts";
import type { TripView } from "../../shared/types.ts";

/** How long something waits before it's told, in case it's put back or there's more of it, and the longest that more of it can hold it up. */
const HOLD = 2 * 60_000, MOST_HOLD = 10 * 60_000;
const DAY = 24 * 3600_000, MOST_TRIES = 5;
/** Jobs can be due after a trip, such as sending the keys back. */
const DAYS_AFTER = 30;
/** When the email goes, in the hours it's still that morning if the server was down at the first. */
const MAIL_FROM = "08:00", MAIL_UNTIL = "10:00";
/** Where nobody has said anything about a clock. */
const SOMEWHERE = "America/New_York";
/** The row that says a device has been here before, so what's new from then on is told. */
const START = "";

interface Told { key: string; at: string; sent: number; once: number; tries: number }
interface On { id: string; trip_id: string; title: string; starts_on: string; ends_on: string; time_zone: string }
const ON = "SELECT p.id, p.trip_id, t.title, t.starts_on, t.ends_on, t.time_zone FROM people p JOIN trips t ON t.id = p.trip_id";
/** Everyone this browser or app is, on each of its trips. Not where they've been taken off, or are marked as not using the app. */
const peopleOn = (db: DB, keyHash: string) => db.prepare(`${ON} JOIN places x ON x.person_id = p.id WHERE x.key_hash = ? AND p.off_at IS NULL AND p.app = 'yes'`).all(keyHash) as unknown as On[];
const isLongOver = (o: On, today: string) => !!o.ends_on && addDays(o.ends_on, DAYS_AFTER) < today;

const rowsOf = (db: DB, person: string, how: string) => new Map((db.prepare("SELECT key, at, sent, once, tries FROM told WHERE person_id = ? AND how = ?").all(person, how) as unknown as Told[]).map((r) => [r.key, r]));
const put = (db: DB, person: string, how: string, n: Pick<Notice, "key" | "once">, at: string, sent: boolean) =>
  void db.prepare("INSERT INTO told (person_id, how, key, at, sent, once) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET sent = MAX(sent, excluded.sent)").run(person, how, n.key, at, sent ? 1 : 0, n.once ? 1 : 0);
/** What isn't so anymore can be told again once it is, unless it's only ever told once. */
function forgetOver(db: DB, person: string, how: string, rows: Map<string, Told>, now: Set<string>, at: Date) {
  const old = new Date(at.getTime() - 60 * DAY).toISOString();
  for (const r of rows.values()) if (r.key !== START && !now.has(r.key) && (!r.once || !r.sent || r.at < old)) db.prepare("DELETE FROM told WHERE person_id = ? AND how = ? AND key = ?").run(person, how, r.key);
}

/** What to tell one person on one device now, already written down as told. */
function takeDue(db: DB, person: string, d: Device, notices: Notice[], now: Date): Notice[] {
  const at = now.toISOString(), rows = rowsOf(db, person, d.key), first = !rows.has(START);
  if (first) put(db, person, d.key, { key: START, once: true }, at, true);
  forgetOver(db, person, d.key, rows, new Set(notices.map((n) => n.key)), now);
  const waiting = notices.filter((n) => {
    const row = rows.get(n.key), quiet = first || d.off.includes(n.kind);
    if (!row || (quiet && !row.sent)) put(db, person, d.key, n, at, quiet);
    return !quiet && !row?.sent;
  });
  const said = new Set(waiting.flatMap((n) => n.covers ?? [])), night = isNight(nowIn(d.zone, now).time);
  const since = (n: Notice) => now.getTime() - new Date(rows.get(n.key)?.at ?? at).getTime();
  const ready = waiting.filter((n) => !said.has(n.key) && (n.night || !night));
  const plans = ready.filter((n) => n.kind === "plans"), ages = plans.map(since);
  const out = ready.filter((n) => n.kind !== "plans" && (n.now || since(n) >= HOLD));
  if (plans.length && (Math.min(...ages) >= HOLD || Math.max(...ages) >= MOST_HOLD)) out.push(together(plans));
  const so = new Set(notices.map((n) => n.key));
  for (const n of out) for (const key of [n.key, ...(n.covers ?? [])]) if (so.has(key)) put(db, person, d.key, { key, once: notices.find((x) => x.key === key)!.once }, at, true);
  return out;
}

const goodFor = (n: Notice): number => (n.kind === "leave" ? (n.night ? 40 * 60 : 10 * 3600) : n.kind === "plans" ? 12 * 3600 : 24 * 3600);
const pageOf = (url: string, trip: string, page: string) => `${url}/#/t/${trip}${page && `/${page}`}`;

export interface Tells {
  push?: Sender;
  send: (m: Mail) => Promise<unknown>;
  /** Where the app is, for what they open. */
  url: string;
  now: () => Date;
  /** Looks up the drives a trip still needs, or nobody would be told when to leave for something no one has opened since it was added. */
  look?: (t: TripView) => Promise<void>;
}
/** What to run every minute. One that's still sending when the next is due isn't started again. */
export function teller(db: DB, { push, send, url, now, look }: Tells): () => Promise<void> {
  let busy = false, changes = -1, hour = "";
  // What each person sees takes a moment to work out, and most minutes nothing has changed.
  const views = new Map<string, TripView>();
  const soFar = () => (db.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
  const see = (o: On): TripView => {
    let v = views.get(o.id);
    if (!v) { views.set(o.id, (v = tripView(db, onTripFor(db, o.trip_id, o.id)))); void look?.(v).catch((e) => console.error(e)); }
    return v;
  };
  /** One that can't be worked out for somebody doesn't stop everyone else's. */
  const each = <X>(list: X[], fn: (x: X) => void) => { for (const x of list) try { fn(x); } catch (e) { console.error(e); } };

  function pushes(sender: Sender, at: Date): (() => Promise<void>)[] {
    const out: (() => Promise<void>)[] = [];
    each(everyDevice(db), (d) => {
      const today = nowIn(d.zone, at).day, on = peopleOn(db, d.key).filter((o) => !isLongOver(o, today));
      const several = on.filter((o) => !o.ends_on || o.ends_on >= today).length > 1;
      each(on, (o) => {
        for (const n of takeDue(db, o.id, d, noticesFor(see(o), at, d.zone), at)) out.push(async () => {
          try {
            await deliver(db, sender, d, { title: n.title, body: [...n.lines, ...(several ? [o.title] : [])].join("\n").slice(0, 1000), url: pageOf(url, o.trip_id, n.page), tag: `${o.trip_id} ${n.tag ?? n.key}` }, { goodFor: goodFor(n), urgent: n.kind !== "planner" });
          } catch (e) {
            console.error(e);
            for (const key of [n.key, ...(n.covers ?? [])]) db.prepare("UPDATE told SET sent = tries + 1 >= ?, tries = tries + 1 WHERE person_id = ? AND how = ? AND key = ?").run(MOST_TRIES, o.id, d.key, key);
          }
        });
      });
    });
    return out;
  }

  function mails(at: Date): (() => Promise<void>)[] {
    const out: (() => Promise<void>)[] = [];
    each(db.prepare("SELECT id, email, zone, mail_day FROM accounts").all() as { id: string; email: string; zone: string | null; mail_day: string | null }[], (a) => {
      const on = db.prepare(`${ON} WHERE p.account_id = ? AND p.off_at IS NULL AND p.app = 'yes' ORDER BY p.rowid DESC`).all(a.id) as unknown as On[];
      const zone = a.zone ?? (on[0]?.time_zone || SOMEWHERE), { day, time } = nowIn(zone, at);
      if (time < MAIL_FROM || time >= MAIL_UNTIL || (a.mail_day ?? "") >= day) return;
      // Looked at once a day, so what comes up after that is in tomorrow's.
      db.prepare("UPDATE accounts SET mail_day = ? WHERE id = ?").run(day, a.id);
      const parts: { name: string; trip: string; rows: Need[]; link: string; stop: string }[] = [], told: { person: string; key: string }[] = [];
      each(on.filter((o) => !isLongOver(o, day)), (o) => {
        const v = see(o), me = v.people.find((p) => p.id === o.id)!, needs = needsOf(v, me, day, tripNow(v, me, at, zone).day);
        const rows = rowsOf(db, o.id, "email"), fresh = needs.filter((n) => !rows.has(n.asked));
        forgetOver(db, o.id, "email", rows, new Set(needs.map((n) => n.asked)), at);
        for (const n of fresh) put(db, o.id, "email", { key: n.asked, once: n.notice.once }, at.toISOString(), true);
        // Written down for them too, or turning notifications off would send all of it once more.
        const { no_daily } = db.prepare("SELECT no_daily FROM people WHERE id = ?").get(o.id) as { no_daily: number };
        if (!fresh.length || no_daily || isPushed(db, push, o.id, "you")) return;
        parts.push({ name: me.name, trip: o.title, rows: needRows(needs), link: pageOf(url, o.trip_id, ""), stop: pageOf(url, o.trip_id, "email") });
        told.push(...fresh.map((n) => ({ person: o.id, key: n.asked })));
      });
      if (parts.length) out.push(async () => {
        try { await send(needMail(a.email, parts.map((p) => ({ ...p, rows: p.rows.map((r) => ({ title: r.row, under: r.under })) })))); }
        catch (e) {
          // It's tried again this morning (resend tries a few times itself), and otherwise it's in tomorrow's.
          console.error(e);
          for (const t of told) db.prepare("DELETE FROM told WHERE person_id = ? AND how = 'email' AND key = ?").run(t.person, t.key);
          if (nowIn(zone, now()).time < "08:05") db.prepare("UPDATE accounts SET mail_day = ? WHERE id = ?").run(addDays(day, -1), a.id);
        }
      });
    });
    return out;
  }

  return async () => {
    if (busy) return;
    busy = true;
    try {
      const at = now(), h = at.toISOString().slice(0, 13);
      if (soFar() !== changes || h !== hour) views.clear();
      const out = [...(push ? pushes(push, at) : []), ...mails(at)];
      [changes, hour] = [soFar(), h];
      await Promise.all(out.map((s) => s()));
    } finally { busy = false; }
  };
}

/** What's there when they turn them on has been seen, or is on Home. From here on it's what's new. */
export function startHere(db: DB, d: Device, now: Date) {
  for (const o of peopleOn(db, d.key)) if (!rowsOf(db, o.id, d.key).has(START)) takeDue(db, o.id, d, noticesFor(tripView(db, onTripFor(db, o.trip_id, o.id)), now, d.zone), now);
}

/** One to try it with, sent to where they pressed it. */
export async function tryOne(db: DB, sender: Sender, on: Me, d: Device | undefined, url: string) {
  if (!d) throw new HttpError(409, "Notifications are off here. Turn them on first.");
  const got = await deliver(db, sender, d, { title: "Notifications work here", body: "You'll see one like this when something needs you.", url: pageOf(url, on.trip.id, ""), tag: `${on.trip.id} try` }, { goodFor: 600, urgent: true }).catch((e) => { console.error(e); throw new HttpError(502, "Couldn't send one. Try again in a minute."); });
  if (!got) throw new HttpError(409, "This phone or computer isn't taking them anymore. Turn them on again.");
}

const zones = new Set<string>();
const isZone = (zone: string): boolean => {
  if (zones.has(zone)) return true;
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); } catch { return false; }
  zones.add(zone);
  return true;
};
/** The clock of the phone or computer that's asking: where it's night for it, and when it's 8 in the morning for its email. */
export function heedZone(db: DB, keyHash: string, zone: string, now: Date) {
  if (!isZone(zone)) return;
  db.prepare("UPDATE push_devices SET zone = ? WHERE key_hash = ? AND zone != ?").run(zone, keyHash, zone);
  // Somebody who has just added their email is looking at what needs them, so the first one is tomorrow.
  db.prepare("UPDATE accounts SET mail_day = COALESCE(mail_day, ?), zone = ? WHERE id = (SELECT account_id FROM sessions WHERE key_hash = ?) AND zone IS NOT ?").run(nowIn(zone, now).day, zone, keyHash, zone);
}
