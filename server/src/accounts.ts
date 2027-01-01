// Signing in by email. A link still opens its own trip without it: an email is what gets someone back in on another phone,
// shows them all their trips in one place, and lets them start one.
import { randomInt, timingSafeEqual } from "node:crypto";
import { type DB, newId, newToken, sha256, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Me } from "./trips.ts";
import { type Mail, signInMail } from "./mail.ts";
import { turnOff } from "./push.ts";

export const MINUTES = 15;
const MOST_TRIES = 5, MOST_EMAILS = 5, HOUR = 3600_000;
/** To everyone together in an hour. Whoever opens a trip's link can have an email sent anywhere, and there's a limit to what can be sent. */
export const MOST_IN_ALL = 40;

export interface Account { id: string; email: string }
interface SignInRow { id: string; email: string; person_id: string | null; code_hash: string; tries: number }

export const accountOf = (db: DB, keyHash: string) =>
  db.prepare("SELECT a.id, a.email FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.key_hash = ?").get(keyHash) as Account | undefined;
const byEmail = (db: DB, email: string) => db.prepare("SELECT id, email FROM accounts WHERE email = ?").get(email) as Account | undefined;

export function emailOf(v: unknown): string {
  const email = String(v ?? "").trim().toLowerCase();
  // The length first, so the pattern is only ever tried on something short.
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email address doesn't look right. Check it and try again.");
  return email;
}

/** Whether this person's trip can be kept under another email from here. Someone else holding their link can't take it over. */
const canChange = (on: Me) => !on.person.account_id || on.person.account_id === on.account?.id;

/**
 * The email to send, or null when this address isn't on a trip here. The answer to whoever asked has to be the same either
 * way, or it would say who has an account. `on` is the trip it's being added from.
 */
export function askToSignIn(db: DB, keyHash: string, on: Me | null, email: string, starters: string[], url: string, now: Date): Mail | null {
  const claims = on && on.person.email !== email ? on : null;
  if (claims && !canChange(claims)) throw new HttpError(403, "This trip is already kept under another email. Sign in with that one first.");
  const known = !!on || !!byEmail(db, email) || starters.includes(email) || !!db.prepare("SELECT 1 FROM devices WHERE key_hash = ?").get(keyHash);
  if (!known) return null;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0"), token = newToken();
  tx(db, () => {
    db.prepare("DELETE FROM sign_ins WHERE expires_at < ?").run(now.toISOString());
    db.prepare("INSERT INTO sign_ins (id, email, person_id, token_hash, code_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(newId(), email, claims?.me.id ?? null, sha256(token), sha256(code), new Date(now.getTime() + MINUTES * 60_000).toISOString());
  });
  return signInMail(email, code, `${url}/#/in/${token}`, MINUTES);
}

/**
 * Counts how often each address is asked for, whether or not it's on a trip, so being told to wait gives nothing away. `sent`
 * counts the emails that went out.
 */
export function emailLimit() {
  const asked = new Map<string, number[]>();
  let out: number[] = [];
  return {
    ask(email: string, now: number) {
      out = out.filter((t) => now - t < HOUR);
      if (out.length >= MOST_IN_ALL) throw new HttpError(429, "A lot of people are signing in right now. Wait an hour, then try again.");
      for (const [e, times] of asked) if (now - times[times.length - 1] > HOUR) asked.delete(e);
      const times = (asked.get(email) ?? []).filter((t) => now - t < HOUR);
      if (times.length >= MOST_EMAILS) throw new HttpError(429, "That's a lot of emails to one address. Wait an hour, then try again.");
      asked.set(email, [...times, now]);
    },
    sent: (now: number) => void out.push(now),
  };
}

/** Signs this browser in with the code or the link from an email. Answers with the trip it was asked from, if there was one. */
export function signIn(db: DB, key: string, by: { token: string } | { email: string; code: string }, now: Date): string | null {
  const at = now.toISOString();
  const live = "SELECT * FROM sign_ins WHERE expires_at > ? AND";
  let row: SignInRow | undefined;
  if ("token" in by) {
    row = db.prepare(`${live} token_hash = ?`).get(at, sha256(by.token)) as unknown as SignInRow | undefined;
    if (!row) throw new HttpError(404, "That link has been used, or it's too old. Ask for a new email.");
  } else {
    row = db.prepare(`${live} email = ? ORDER BY rowid DESC LIMIT 1`).get(at, by.email) as unknown as SignInRow | undefined;
    if (row && row.tries >= MOST_TRIES) throw new HttpError(429, "That's too many tries. Ask for a new code.");
    if (!row || !timingSafeEqual(Buffer.from(sha256(by.code.replace(/\D/g, ""))), Buffer.from(row.code_hash))) {
      if (row) db.prepare("UPDATE sign_ins SET tries = tries + 1 WHERE id = ?").run(row.id);
      throw new HttpError(403, "That isn't the code. Check the newest email from us and try again.");
    }
  }
  const { email, person_id } = row, hash = sha256(key);
  return tx(db, () => {
    // Every email that was sent to this address stops working, not only the one that was used.
    db.prepare("DELETE FROM sign_ins WHERE email = ?").run(email);
    let account = byEmail(db, email);
    const person = person_id ? (db.prepare("SELECT id, trip_id, account_id FROM people WHERE id = ?").get(person_id) as { id: string; trip_id: string; account_id: string | null } | undefined) : undefined;
    if (person?.account_id && !account) {
      // They're changing the address their trips are kept under.
      db.prepare("UPDATE accounts SET email = ? WHERE id = ?").run(email, person.account_id);
      account = { id: person.account_id, email };
    } else if (person?.account_id && account!.id !== person.account_id) throw new HttpError(409, "That email already has trips of its own here. Sign in with it to see them.");
    if (!account) {
      account = { id: newId(), email };
      db.prepare("INSERT INTO accounts (id, email, created_at) VALUES (?, ?, ?)").run(account.id, email, at);
    }
    if (person) {
      const other = db.prepare("SELECT id, name FROM people WHERE trip_id = ? AND account_id = ?").get(person.trip_id, account.id) as { id: string; name: string } | undefined;
      if (other && other.id !== person.id) throw new HttpError(409, `On this trip, that's already ${other.name}'s email. Use another one.`);
      keep(db, account.id, person.id);
    }
    // The other trips this browser opened from links are theirs too.
    for (const p of db.prepare("SELECT person_id FROM devices WHERE key_hash = ?").all(hash) as { person_id: string }[]) keep(db, account.id, p.person_id);
    db.prepare("INSERT INTO sessions (key_hash, account_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET account_id = excluded.account_id").run(hash, account.id, at);
    // Signed in, they're themselves on their own trips, whoever's link this browser opened before.
    db.prepare("DELETE FROM devices WHERE key_hash = ? AND trip_id IN (SELECT trip_id FROM people WHERE account_id = ?)").run(hash, account.id);
    return person?.trip_id ?? null;
  });
}

/** Puts someone's place on a trip under an account, unless it's under one already or the account has a place on that trip. */
export function keep(db: DB, accountId: string, personId: string) {
  db.prepare("UPDATE people SET account_id = ?1 WHERE id = ?2 AND account_id IS NULL AND trip_id NOT IN (SELECT trip_id FROM people WHERE account_id = ?1)").run(accountId, personId);
}

/** Forgets this browser: the email it signed in with, and every link it opened. */
export function signOut(db: DB, keyHash: string) {
  tx(db, () => {
    db.prepare("DELETE FROM sessions WHERE key_hash = ?").run(keyHash);
    db.prepare("DELETE FROM devices WHERE key_hash = ?").run(keyHash);
    db.prepare("DELETE FROM share_keys WHERE key_hash = ?").run(keyHash);
    turnOff(db, keyHash);
  });
}
