import { Agent } from "node:https";
import { isIP } from "node:net";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { type Apple, isToken } from "./apple.ts";
import { type Body, oneOf } from "./check.ts";
import { type DB, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { isPublicAddress, publicLookup } from "./fetchPicture.ts";
import type { Me } from "./trips.ts";
import { PUSH_KINDS, type PushKind } from "../../shared/notify.ts";
import type { PushHere } from "../../shared/types.ts";

// Which phones and computers have notifications on, and sending them one. What's worth sending is notify.ts. In a browser each is encrypted to that browser,
// so Apple, Google or Mozilla, who carry them, can't read it. The iPhone app's go through Apple as they are (apple.ts).

export interface Push {
  title: string;
  body: string;
  /** The page it opens, as a full address. */
  url: string;
  /** One with the same name takes the place of the one before, so one that was sent twice shows once. */
  tag: string;
}
/** How long it's worth delivering to a phone that's off, in seconds, and whether to wake one that's asleep. */
export interface How { goodFor: number; urgent: boolean }
export interface Browser { endpoint: string; p256dh: string; auth: string }
/** An iPhone with the app, by the address Apple gave it. `test` is whether that's from Apple's test service, as it is in a build put on from Xcode. */
export interface Iphone { token: string; test: boolean }
export interface Sender {
  /** What a browser needs to turn them on. */
  key: string;
  /** False when that browser is gone for good. An error is that it couldn't be sent now. */
  web: (to: Browser, push: Push, how: How) => Promise<boolean>;
  /** Null when the app is gone from that phone, and otherwise where Apple took it. Left out until this server has a key from Apple. */
  app?: (to: Iphone, push: Push, how: How) => Promise<Iphone | null>;
}

const guarded = new Agent({ lookup: publicLookup });
/** A browser says itself where its notifications go, so that can be anything. It's never somewhere private. */
function isPushAddress(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 1000 || !URL.canParse(raw)) return false;
  const { protocol, port, hostname } = new URL(raw), host = hostname.replace(/^\[|\]$/g, "");
  return protocol === "https:" && !port && (!isIP(host) || isPublicAddress(host));
}

/** The pair of keys browsers know this server by. It makes them itself the first time, so there's nothing to set up, and has to keep them: with others, nobody's
 *  notifications would arrive anymore. */
export function ownKeys(db: DB): { publicKey: string; privateKey: string } {
  const have = db.prepare("SELECT value FROM own_keys WHERE name = 'push'").get() as { value: string } | undefined;
  if (have) return JSON.parse(have.value);
  const made = generateVAPIDKeys();
  db.prepare("INSERT INTO own_keys (name, value) VALUES ('push', ?)").run(JSON.stringify(made));
  return made;
}
/** `site` is this app's own address, which is who a push service is told it's from. */
export function pushSender(keys: { publicKey: string; privateKey: string }, site: string, apple?: Apple): Sender {
  return {
    key: keys.publicKey,
    async web(to, push, { goodFor, urgent }) {
      if (!isPushAddress(to.endpoint)) return false;
      try {
        await sendNotification({ endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } }, JSON.stringify(push), { vapidDetails: { subject: site, ...keys }, TTL: goodFor, urgency: urgent ? "high" : "normal", timeout: 10_000, agent: guarded });
        return true;
      } catch (e) {
        const { statusCode } = e as { statusCode?: number };
        if (statusCode === 404 || statusCode === 410) return false;
        // Its own words have the address in them, which is that browser's alone.
        throw new Error(`The push service at ${new URL(to.endpoint).host} answered ${statusCode ?? "nothing"}`);
      }
    },
    ...(apple ? { app: (to: Iphone, push: Push, how: How) => apple.notify(to, push, how) } : {}),
  };
}

// ---- Who has them on ----

interface Row { key_hash: string; endpoint: string; p256dh: string | null; auth: string | null; test: number; zone: string; off: string; at: string }
export interface Device { zone: string; off: PushKind[]; key: string; to: { browser: Browser } | { iphone: Iphone } }
const deviceOf = (r: Row): Device => ({ zone: r.zone, off: JSON.parse(r.off), key: r.key_hash, to: r.p256dh && r.auth ? { browser: { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth } } : { iphone: { token: r.endpoint, test: !!r.test } } });

/** Every device of theirs that has them on, the one they used last first. A device is theirs while the trip opens as them on it (`places`, db.ts), so one that signs
 *  out, or whose link was replaced, isn't told anything more. */
export const devicesOf = (db: DB, person: string): Device[] =>
  (db.prepare("SELECT d.* FROM push_devices d JOIN places x ON x.key_hash = d.key_hash WHERE x.person_id = ? ORDER BY d.at DESC").all(person) as unknown as Row[]).map(deviceOf);
export const everyDevice = (db: DB): Device[] => (db.prepare("SELECT * FROM push_devices").all() as unknown as Row[]).map(deviceOf);
export const deviceHere = (db: DB, keyHash: string): Device | undefined => { const r = db.prepare("SELECT * FROM push_devices WHERE key_hash = ?").get(keyHash) as Row | undefined; return r && deviceOf(r); };
/** Whether they'd be told on a phone or computer, so an email about the same thing isn't sent too. */
export const isPushed = (db: DB, sender: Sender | undefined, person: string, kind: PushKind): boolean =>
  !!sender && devicesOf(db, person).some((d) => !d.off.includes(kind) && ("browser" in d.to || !!sender.app));
export const pushHere = (db: DB, sender: Sender | undefined, on: Me): PushHere | undefined => {
  if (!sender || !on.keyHash) return undefined;
  const here = deviceHere(db, on.keyHash);
  return { key: sender.key, app: !!sender.app, on: !!here, off: here?.off ?? [] };
};

const zoneIn = (v: unknown): string => { try { return new Intl.DateTimeFormat("en-US", { timeZone: String(v) }).resolvedOptions().timeZone; } catch { throw new HttpError(400, "Couldn't tell which time zone this phone is in. Check its date and time settings, then try again."); } };
const COULDNT = "Couldn't turn on notifications here. Try again.";
/** Turns them on for this browser or app, or says that its address or its time zone is another one now. Which kinds it gets stays as it was. */
export function turnOn(db: DB, sender: Sender | undefined, on: Me, b: Body, at: string) {
  if (!sender || !on.keyHash) throw new HttpError(404, "Notifications aren't set up here.");
  if (on.person.app !== "yes") throw new HttpError(403, on.person.app === "child" ? "Children don't get notifications." : "You're marked as not using the app, so you wouldn't get any. Ask whoever is planning the trip to change that.");
  const zone = zoneIn(b.zone), keys = (b.keys && typeof b.keys === "object" ? b.keys : {}) as Body;
  let endpoint: string, p256dh: string | null = null, auth: string | null = null;
  if ("iphone" in b) {
    if (!sender.app) throw new HttpError(409, "Notifications don't work in the iPhone app yet.");
    if (!isToken(b.iphone)) throw new HttpError(400, COULDNT);
    endpoint = b.iphone;
  } else {
    if (!isPushAddress(b.endpoint) || typeof keys.p256dh !== "string" || typeof keys.auth !== "string" || keys.p256dh.length > 200 || keys.auth.length > 100) throw new HttpError(400, COULDNT);
    [endpoint, p256dh, auth] = [b.endpoint, keys.p256dh, keys.auth];
  }
  tx(db, () => {
    // Somebody cleared this browser and came in again, so it's the same one with another cookie.
    const was = db.prepare("SELECT key_hash FROM push_devices WHERE endpoint = ? AND key_hash != ?").get(endpoint, on.keyHash!) as { key_hash: string } | undefined;
    if (was) turnOff(db, was.key_hash);
    db.prepare("INSERT INTO push_devices (key_hash, endpoint, p256dh, auth, zone, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (key_hash) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, zone = excluded.zone, at = excluded.at")
      .run(on.keyHash!, endpoint, p256dh, auth, zone, at);
  });
}
/** Turned on again, it starts from what's so then, so what it was told is forgotten too. */
export function turnOff(db: DB, keyHash: string) {
  db.prepare("DELETE FROM push_devices WHERE key_hash = ?").run(keyHash);
  db.prepare("DELETE FROM told WHERE how = ?").run(keyHash);
}
/** One kind, on or off, for this phone or computer (the owner's choice, 31 December 2026, over only on or off). */
export function setKind(db: DB, on: Me, b: Body) {
  const kind = oneOf(b.kind, PUSH_KINDS, "The kind"), here = on.keyHash && deviceHere(db, on.keyHash);
  if (!here) throw new HttpError(409, "Notifications are off here. Turn them on first.");
  db.prepare("UPDATE push_devices SET off = ? WHERE key_hash = ?").run(JSON.stringify(PUSH_KINDS.filter((k) => (k === kind ? b.on !== true : here.off.includes(k)))), here.key);
}

/** Sends one to a device. False when it's gone, and then it's forgotten. */
export async function deliver(db: DB, sender: Sender, d: Device, push: Push, how: How): Promise<boolean> {
  if ("browser" in d.to) {
    const got = await sender.web(d.to.browser, push, how);
    if (!got) turnOff(db, d.key);
    return got;
  }
  // Kept, in case this server has no key from Apple for a while.
  if (!sender.app) return false;
  const { iphone } = d.to, took = await sender.app(iphone, push, how);
  if (!took) turnOff(db, d.key);
  else if (took.test !== iphone.test) db.prepare("UPDATE push_devices SET test = ? WHERE endpoint = ?").run(took.test ? 1 : 0, iphone.token);
  return !!took;
}
