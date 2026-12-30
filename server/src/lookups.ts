import type { DB } from "./db.ts";
import type { Rates } from "../../shared/total.ts";
import { CURRENCIES, type Currency } from "../../shared/types.ts";

// What other services answered, kept so they're asked as little as possible: here exchange rates, and where a town is in places.ts.

export function kept<T>(db: DB, what: string, key: string): { value: T; at: number } | null {
  const row = db.prepare("SELECT value, at FROM looked_up WHERE what = ? AND key = ?").get(what, key) as { value: string; at: string } | undefined;
  return row ? { value: JSON.parse(row.value) as T, at: Date.parse(row.at) } : null;
}
export const keep = (db: DB, what: string, key: string, value: unknown, now: Date) =>
  void db.prepare("INSERT INTO looked_up (what, key, value, at) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value, at = excluded.at").run(what, key, JSON.stringify(value), now.toISOString());

/** Asks for how many of each currency a dollar is. */
export type GetRates = () => Promise<Rates>;

/** Frankfurter (https://frankfurter.dev) is free, needs no key, and is only asked for rates: nothing about a trip or a person is in the address. */
export const frankfurter: GetRates = async () => {
  const others = CURRENCIES.filter((c) => c !== "USD");
  const res = await fetch(`https://api.frankfurter.dev/v2/rates?base=USD&quotes=${others.join(",")}`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Frankfurter answered ${res.status}`);
  return ratesFrom(await res.json());
};
/** Its answer is a list with one line for each currency, and each can be from another day. The newest is the one that's said. */
export function ratesFrom(answer: unknown): Rates {
  const rows = (Array.isArray(answer) ? answer : []) as { date?: unknown; quote?: unknown; rate?: unknown }[];
  const good = rows.filter((r): r is { date: string; quote: Currency; rate: number } => typeof r.date === "string" && typeof r.rate === "number" && r.rate > 0 && CURRENCIES.includes(r.quote as Currency));
  if (!good.length) throw new Error("Frankfurter answered with no rates");
  return { day: good.map((r) => r.date).sort().at(-1)!, per: { USD: 1, ...Object.fromEntries(good.map((r) => [r.quote, r.rate])) } };
}

const FRESH_MS = 12 * 60 * 60_000;
/** After it couldn't be reached, it isn't asked again for this long, so nobody waits for it each time. */
const REST_MS = 5 * 60_000;
/** Today's rates, or the last ones there were while it can't be reached. Null when there have never been any. */
export function ratesOn(db: DB, get: GetRates | undefined) {
  let resting = 0, asking: Promise<void> | null = null;
  return async (now: Date): Promise<Rates | null> => {
    const have = kept<Rates>(db, "rates", "USD");
    if (!get || (have && now.getTime() - have.at < FRESH_MS) || now.getTime() < resting) return have?.value ?? null;
    asking ??= get().then((r) => keep(db, "rates", "USD", r, now), (e) => { resting = now.getTime() + REST_MS; console.error(e); }).finally(() => { asking = null; });
    await asking;
    return kept<Rates>(db, "rates", "USD")?.value ?? null;
  };
}
