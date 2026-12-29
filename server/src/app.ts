import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { timingSafeEqual } from "node:crypto";
import { type DB, newToken, sha256 } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Body } from "./check.ts";
import { addPhoto, MAX_PHOTO, saveAnswer, saveStay, stayIn } from "./stays.ts";
import * as T from "./trips.ts";
import { addDates, answerDates, askAgain, pickDates, removeDates } from "./dates.ts";
import { mountConnect } from "./connect.ts";
import { checkAuthorize, connectionsOf, denyRedirect, disconnect, issueCode, OAuthError } from "./oauth.ts";
import { calendarFile } from "./calendar.ts";

export interface Config {
  /** Typed to start a trip, so strangers can't fill the server. Without one anyone can, which is only for a computer of your own. */
  startCode: string;
  secureCookies: boolean;
  now: () => Date;
}
const COOKIE = "trip_key";

export function createApp(db: DB, cfg: Config) {
  const app = new Hono();
  app.use(secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'self'"], imgSrc: ["'self'", "blob:", "data:"], styleSrc: ["'self'", "'unsafe-inline'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'self'"] },
    // Links people are sent are the way in, so no other site is told the address they came from.
    referrerPolicy: "same-origin",
  }));
  app.onError((e, c) => {
    if (e instanceof HttpError) return c.json({ error: e.message }, e.status);
    if (e instanceof OAuthError) return c.json({ error: e.message }, 400);
    console.error(e);
    return c.json({ error: "Something went wrong here. Try again in a minute." }, 500);
  });

  const api = new Hono();
  api.use(async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    c.header("X-Robots-Tag", "noindex");
    // The cookie is only sent from this site (SameSite), and a change also has to say it came from here.
    const origin = c.req.header("Origin");
    if (c.req.method !== "GET" && origin && (URL.canParse(origin) ? new URL(origin).host : "") !== (c.req.header("X-Forwarded-Host") ?? c.req.header("Host") ?? new URL(c.req.url).host)) throw new HttpError(403, "That didn't come from this app.");
    await next();
  });
  api.use("*", bodyLimit({ maxSize: MAX_PHOTO + 1000, onError: () => { throw new HttpError(413, "That's too big to send."); } }));

  const key = (c: Context) => getCookie(c, COOKIE);
  const newKey = (c: Context) => {
    const k = key(c) ?? newToken();
    setCookie(c, COOKIE, k, { httpOnly: true, sameSite: "Lax", secure: cfg.secureCookies, path: "/", maxAge: 60 * 60 * 24 * 400 });
    return k;
  };
  const body = async (c: Context): Promise<Body> => {
    if (!(c.req.header("Content-Type") ?? "").includes("application/json")) throw new HttpError(400, "Couldn't read that.");
    const b = await c.req.json().catch(() => null);
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "Couldn't read that.");
    return b as Body;
  };
  const at = () => cfg.now().toISOString();
  const on = (c: Context) => T.onTrip(db, key(c), c.req.param("trip")!);
  /** A change to a trip, answered with the trip as it is now, so the screen always shows what was saved. */
  const change = (fn: (on: T.Me, b: Body, c: Context) => unknown) => async (c: Context) => {
    on(c);
    const b = c.req.method === "DELETE" ? {} : await body(c);
    fn(on(c), b, c);
    return c.json(T.tripView(db, on(c)));
  };
  const id = (c: Context) => c.req.param("id")!;

  // Wrong codes are slowed for everyone at once: only a person starting a trip ever types one.
  let wrong: number[] = [];
  api.get("/trips", (c) => c.json({ trips: T.tripsFor(db, key(c)), needsCode: !!cfg.startCode }));
  api.post("/trips", async (c) => {
    const b = await body(c);
    if (cfg.startCode) {
      const now = cfg.now().getTime();
      wrong = wrong.filter((t) => now - t < 15 * 60_000);
      if (wrong.length >= 20) throw new HttpError(429, "Too many wrong codes. Try again in 15 minutes.");
      const [a, e] = [sha256(String(b.code ?? "").trim()), sha256(cfg.startCode)];
      if (!timingSafeEqual(Buffer.from(a), Buffer.from(e))) { wrong.push(now); throw new HttpError(403, "That isn't the code for starting a trip."); }
    }
    return c.json({ id: T.startTrip(db, newKey(c), b, at()) });
  });
  // Links are sent in the body, never the address, so they don't end up in a log.
  api.post("/enter", async (c) => { const b = await body(c); return c.json({ id: T.enter(db, newKey(c), b, at()) }); });
  api.post("/group", async (c) => c.json(T.lookAtGroupLink(db, await body(c))));
  api.post("/join", async (c) => { const b = await body(c); return c.json({ id: T.joinByGroupLink(db, newKey(c), b, at()) }); });

  api.get("/trips/:trip", (c) => c.json(T.tripView(db, on(c))));
  api.patch("/trips/:trip", change((o, b) => T.changeTrip(db, T.planning(o), b)));
  api.post("/trips/:trip/switch", change((o, b, c) => T.switchTo(db, key(c)!, o, b, at())));
  api.get("/trips/:trip/calendar.ics", (c) => {
    const view = T.tripView(db, on(c));
    return c.body(calendarFile(view, cfg.now()), 200, { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="trip.ics"' });
  });

  api.post("/trips/:trip/dates", change((o, b) => addDates(db, T.planning(o), b)));
  api.put("/trips/:trip/dates/answers", change((o, b) => answerDates(db, o, b)));
  api.post("/trips/:trip/dates/again", change((o) => askAgain(db, T.planning(o))));
  api.post("/trips/:trip/dates/:id/pick", change((o, _, c) => pickDates(db, T.planning(o), id(c))));
  api.delete("/trips/:trip/dates/:id", change((o, _, c) => removeDates(db, T.planning(o), id(c))));

  api.post("/trips/:trip/people", change((o, b) => T.addPerson(db, T.planning(o), b)));
  api.patch("/trips/:trip/people/:id", change((o, b, c) => T.changePerson(db, o, id(c), b)));
  api.delete("/trips/:trip/people/:id", change((o, _, c) => T.removePerson(db, o, id(c))));
  api.post("/trips/:trip/people/:id/link", change((o, _, c) => T.freshLink(db, key(c)!, o, id(c))));

  const ids = (o: T.Me) => new Set(o.people.map((p) => p.id));
  api.post("/trips/:trip/stays", async (c) => { const o = T.planning(on(c)); const made = saveStay(db, o.trip.id, null, await body(c), ids(o), at()); return c.json({ made, trip: T.tripView(db, on(c)) }); });
  api.patch("/trips/:trip/stays/:id", change((o, b, c) => saveStay(db, T.planning(o).trip.id, id(c), b, ids(o), at())));
  api.delete("/trips/:trip/stays/:id", change((o, _, c) => { stayIn(db, T.planning(o).trip.id, id(c)); db.prepare("DELETE FROM stays WHERE id = ?").run(id(c)); }));
  api.put("/trips/:trip/stays/:id/answers", change((o, b, c) => saveAnswer(db, o.trip.id, id(c), o.me, b, o.people.length)));
  api.post("/trips/:trip/stays/:id/photos", async (c) => {
    const o = T.planning(on(c));
    addPhoto(db, o.trip.id, id(c), c.req.query("kind"), c.req.query("room"), Buffer.from(await c.req.arrayBuffer()));
    return c.json(T.tripView(db, on(c)));
  });
  const photo = (o: T.Me, photoId: string) => {
    const p = db.prepare("SELECT p.id, p.stay_id, p.type, p.bytes FROM photos p JOIN stays s ON s.id = p.stay_id WHERE p.id = ? AND s.trip_id = ?").get(photoId, o.trip.id) as { id: string; stay_id: string; type: string; bytes: Uint8Array } | undefined;
    if (!p || (!o.me.planner && !stayIn(db, o.trip.id, p.stay_id).facts.shown)) throw new HttpError(404, "That picture isn't here anymore.");
    return p;
  };
  // A picture never changes under its id, so a phone keeps it, and has it with no signal.
  api.get("/trips/:trip/photos/:id", (c) => { const p = photo(on(c), id(c)); return c.body(new Uint8Array(p.bytes), 200, { "Content-Type": p.type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" }); });
  api.delete("/trips/:trip/photos/:id", change((o, _, c) => db.prepare("DELETE FROM photos WHERE id = ?").run(photo(T.planning(o), id(c)).id)));

  api.post("/trips/:trip/items", change((o, b) => T.saveItem(db, o, null, b)));
  api.patch("/trips/:trip/items/:id", change((o, b, c) => T.saveItem(db, o, id(c), b)));
  api.delete("/trips/:trip/items/:id", change((o, _, c) => T.removeItem(db, o, id(c))));
  api.put("/trips/:trip/items/:id/coming", change((o, b, c) => T.setComing(db, o, id(c), b)));
  api.post("/trips/:trip/questions", change((o, b) => T.askQuestion(db, o, b)));
  api.put("/trips/:trip/questions/:id/vote", change((o, b, c) => T.vote(db, o, id(c), b)));
  api.put("/trips/:trip/questions/:id/settled", change((o, b, c) => T.settleQuestion(db, o, id(c), b)));
  api.delete("/trips/:trip/questions/:id", change((o, _, c) => T.removeQuestion(db, o, id(c))));
  api.post("/trips/:trip/packing", change((o, b) => T.addPacking(db, o, b)));
  api.patch("/trips/:trip/packing/:id", change((o, b, c) => T.changePacking(db, o, id(c), b)));
  api.delete("/trips/:trip/packing/:id", change((o, _, c) => T.removePacking(db, o, id(c))));
  api.post("/trips/:trip/costs", change((o, b) => T.saveCost(db, o, null, b)));
  api.patch("/trips/:trip/costs/:id", change((o, b, c) => T.saveCost(db, o, id(c), b)));
  api.delete("/trips/:trip/costs/:id", change((o, _, c) => T.removeCost(db, o, id(c))));

  // Letting an app in (oauth.ts): what it's asking for, then Allow or Cancel, which both answer with where to go next.
  const asked = (b: Body) => checkAuthorize(db, b.query && typeof b.query === "object" ? (b.query as Body) : {});
  api.post("/connect", async (c) => { const r = asked(await body(c)); return c.json({ name: r.clientName, host: new URL(r.redirectUri).host, trips: T.tripsFor(db, key(c)) }); });
  api.post("/connect/answer", async (c) => {
    const b = await body(c);
    const r = asked(b);
    if (b.allow !== true) return c.json({ redirect: denyRedirect(r) });
    if (!T.tripsFor(db, key(c)).length) throw new HttpError(401, "Open the link you were sent first, so it's clear who you are.");
    return c.json({ redirect: issueCode(db, sha256(key(c)!), r, cfg.now()) });
  });
  api.get("/trips/:trip/connections", (c) => c.json(connectionsOf(db, on(c).me.id)));
  api.delete("/trips/:trip/connections/:id", (c) => { const me = on(c).me.id; disconnect(db, me, id(c)); return c.json(connectionsOf(db, me)); });
  api.all("*", () => { throw new HttpError(404, "There's nothing here."); });

  app.route("/api", api);
  mountConnect(app, db, { https: cfg.secureCookies, now: cfg.now });
  app.get("/health", (c) => c.text("ok"));
  return app;
}
