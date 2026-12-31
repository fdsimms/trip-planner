import { openDb } from "../src/db.ts";
import { createApp, type Config } from "../src/app.ts";
import type { Mail } from "../src/mail.ts";
import { partsFor } from "../../shared/rules.ts";
import type { Part, Stay, TripView } from "../../shared/types.ts";
import type { How, Push, Sender } from "../src/push.ts";

export const HOST = "https://trips.example.com";
/** What someone who isn't bringing a pet is asked about a place. */
export const NO_PET = partsFor({ petPeople: [] }, "");
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

/** Stands in for the services that carry notifications. `gone` is the phones that don't take any anymore, and `down` is all of them failing. */
export function fakePush(app = true) {
  const sent: (Push & { to: string; how: How })[] = [], state = { gone: new Set<string>(), down: false };
  const take = (to: string, push: Push, how: How) => { if (state.down) throw new Error("Down"); if (state.gone.has(to)) return false; sent.push({ ...push, to, how }); return true; };
  const push: Sender = { key: "the-key", web: async (to, p, how) => take(to.endpoint, p, how), ...(app ? { app: async (to, p, how) => (take(to.token, p, how) ? { ...to, test: true } : null) } : {}) };
  /** What has come since the last time this was asked. */
  const got = () => sent.splice(0);
  return { push, got, state };
}
/** What a browser says when it turns them on. */
export const device = (name: string, zone = "America/New_York") => ({ endpoint: `https://push.example.com/${name}`, keys: { p256dh: "p", auth: "a" }, zone });

/** The real app over a database in memory. `browser` is one phone or computer with its own cookies. */
export function setup(starters: string[] = [], send?: (m: Mail) => Promise<unknown>, more: Partial<Pick<Config, "places" | "numbers" | "maps" | "rates" | "inbox" | "push">> = {}) {
  const db = openDb(":memory:");
  const clock = { now: new Date(2027, 2, 1, 12) };
  const mail: Mail[] = [];
  const app = createApp(db, { starters, url: HOST, send: send ?? (async (m) => mail.push(m)), secureCookies: true, now: () => clock.now, ...more });
  const browser = () => {
    let cookie = "";
    const raw = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const bytes = body instanceof Uint8Array, form = body instanceof FormData;
      const res = await app.request(`${HOST}/api${path}`, { method, headers: { Host: "trips.example.com", Origin: HOST, Cookie: cookie, ...(form ? {} : { "Content-Type": bytes ? "image/png" : "application/json" }), ...headers }, body: body === undefined ? undefined : bytes || form ? (body as unknown as BodyInit) : JSON.stringify(body) });
      const set = res.headers.get("Set-Cookie");
      if (set) cookie = set.split(";")[0];
      return res;
    };
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await raw(method, path, body);
      return { status: res.status, json: (await res.json()) as any };
    };
    /** The same, for a call that has to work. */
    const ok = async (method: string, path: string, body?: unknown) => {
      const r = await call(method, path, body);
      if (r.status !== 200) throw new Error(`${method} ${path}: ${r.status} ${r.json.error}`);
      return r.json;
    };
    return { raw, call, ok };
  };
  /** The code in the newest email, or "" when nothing was sent to that address. */
  const codeFor = (to: string) => [...mail].reverse().find((m) => m.to === to)?.subject.slice(0, 6) ?? "";
  return { db, app, clock, browser, mail, codeFor };
}
export type Browser = ReturnType<ReturnType<typeof setup>["browser"]>;

/** A trip planned by Robin, with Pat and Lee on it, each in a browser of their own. */
export async function trip(more?: Parameters<typeof setup>[2]) {
  const s = setup([], undefined, more);
  const robin = s.browser();
  const { id } = await robin.ok("POST", "/trips", { title: "The coast", startsOn: "2027-07-10", endsOn: "2027-07-17", name: "Robin", others: ["Pat", "Lee"] });
  const T = `/trips/${id}`;
  const view = (b: Browser): Promise<TripView> => b.ok("GET", T);
  const v = await view(robin);
  const [r, p, l] = v.people;
  const [pat, lee] = [s.browser(), s.browser()];
  await pat.ok("POST", "/enter", { token: p.token });
  await lee.ok("POST", "/enter", { token: l.token });
  const house = async (facts: object = {}) => {
    const { made } = await robin.ok("POST", `${T}/stays`, { title: "Blue house", around: "town", neighbors: "next", spot: "exact", shown: true, ...facts });
    return made as string;
  };
  const stay = async (b: Browser, stayId: string): Promise<Stay> => (await view(b)).stays.find((x) => x.id === stayId)!;
  const answer = async (b: Browser, stayId: string, part: Part, a = "works", note = "") => b.call("PUT", `${T}/stays/${stayId}/answers`, { part, answer: a, note, key: (await stay(b, stayId)).keys[part] });
  return { ...s, id, T, view, robin, pat, lee, ids: { robin: r.id, pat: p.id, lee: l.id }, people: v.people, token: v.token!, house, stay, answer };
}

/** Someone who's there for the whole trip, for the shared rules. */
export const guest = (id: string) => ({ id, name: id, arrives: null, leaves: null });
