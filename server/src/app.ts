import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { type DB, newToken, sha256 } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Body } from "./check.ts";
import { addPhoto, MAX_PHOTO, removePhoto, removeStay, saveAnswer, saveStay, stayIn } from "./stays.ts";
import * as T from "./trips.ts";
import { removePlanned, savePlanned } from "./planned.ts";
import { accountOf, askToSignIn, emailLimit, emailOf, signIn, signOut } from "./accounts.ts";
import type { Mail } from "./mail.ts";
import type { Front } from "../../shared/types.ts";
import { addDates, answerDates, askAgain, pickDates, removeDates } from "./dates.ts";
import { mountConnect } from "./connect.ts";
import { checkAuthorize, connectionsOf, denyRedirect, disconnect, issueCode, OAuthError } from "./oauth.ts";
import { calendarFile } from "./calendar.ts";
import { problemMails, sawNews } from "./news.ts";
import { addTodo, checkTodo, connectedTrip, forgetConnected, removeTodo, saveConnected } from "./todos.ts";
import { dayKey } from "../../shared/dates.ts";
import { keyForAccessToken } from "./oauth.ts";

export interface Config {
  /** Emails that can sign in without having been on a trip. Everyone else needs a link first, so strangers can't fill the
   *  server. With none, anyone can start a trip without signing in, which is only for a computer of your own. */
  starters: string[];
  /** Where the app is, for links in emails. */
  url: string;
  send: (mail: Mail) => Promise<unknown>;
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

  api.get("/trips", (c) => { const k = key(c); return c.json({ trips: T.tripsFor(db, k), email: (k && accountOf(db, sha256(k))?.email) || null, asks: cfg.starters.length > 0 } satisfies Front); });
  api.post("/trips", async (c) => {
    const b = await body(c), k = newKey(c);
    if (cfg.starters.length && !accountOf(db, sha256(k))) throw new HttpError(403, "Sign in with your email first, then start the trip.");
    return c.json({ id: T.startTrip(db, k, b, at()) });
  });

  // The answer is the same whether or not the address is on a trip here, so nobody can find out who has one.
  const limit = emailLimit();
  api.post("/sign-in", async (c) => {
    const b = await body(c), email = emailOf(b.email), k = newKey(c);
    const from = typeof b.trip === "string" ? T.onTrip(db, k, b.trip) : null;
    const now = cfg.now();
    limit.ask(email, now.getTime());
    const mail = askToSignIn(db, sha256(k), from, email, cfg.starters, cfg.url, now);
    if (mail) limit.sent(now.getTime());
    if (mail) await cfg.send(mail).catch((e) => { console.error(e); throw new HttpError(502, "Couldn't send the email. Try again in a minute."); });
    return c.json({ sent: true });
  });
  api.post("/sign-in/code", async (c) => { const b = await body(c); return c.json({ id: signIn(db, newKey(c), { email: emailOf(b.email), code: String(b.code ?? "") }, cfg.now()) }); });
  api.post("/sign-in/link", async (c) => { const b = await body(c); return c.json({ id: signIn(db, newKey(c), { token: String(b.token ?? "") }, cfg.now()) }); });
  api.post("/sign-out", async (c) => { const k = key(c); if (k) signOut(db, sha256(k)); return c.json({ out: true }); });

  // Links are sent in the body, never the address, so they don't end up in a log.
  api.post("/enter", async (c) => { const b = await body(c); return c.json({ id: T.enter(db, newKey(c), b, at()) }); });
  api.post("/group", async (c) => c.json(T.lookAtGroupLink(db, await body(c))));
  api.post("/join", async (c) => { const b = await body(c); return c.json({ id: T.joinByGroupLink(db, newKey(c), b, at()) }); });

  api.get("/trips/:trip", (c) => c.json(T.tripView(db, on(c))));
  api.patch("/trips/:trip", change((o, b) => T.changeTrip(db, T.planning(o), b)));
  api.delete("/trips/:trip", (c) => { T.removeTrip(db, on(c)); return c.json({ deleted: true }); });
  api.post("/trips/:trip/switch", change((o, b, c) => T.switchTo(db, key(c)!, o, b, at())));
  api.get("/trips/:trip/calendar.ics", (c) => {
    const view = T.tripView(db, on(c));
    return c.body(calendarFile(view, cfg.now()), 200, { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="trip.ics"' });
  });

  api.post("/trips/:trip/dates", change((o, b) => addDates(db, T.planning(o), b, at())));
  api.put("/trips/:trip/dates/answers", change((o, b) => answerDates(db, o, b, at())));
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
  api.delete("/trips/:trip/stays/:id", change((o, _, c) => removeStay(db, T.planning(o).trip.id, id(c))));
  api.put("/trips/:trip/stays/:id/answers", change((o, b, c) => {
    const when = at(), part = saveAnswer(db, o.trip.id, id(c), o.me, b, o.people, when);
    // Not waited for: their answer is saved whether or not anyone can be told.
    for (const { mail, unsent } of problemMails(db, o, id(c), stayIn(db, o.trip.id, id(c)).facts.title, part, cfg.url, when)) void cfg.send(mail).catch((e) => { console.error(e); unsent(); });
  }));
  api.put("/trips/:trip/news/seen", change((o, b) => sawNews(db, o, b)));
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
  api.delete("/trips/:trip/photos/:id", change((o, _, c) => removePhoto(db, T.planning(o).trip.id, id(c))));

  api.post("/trips/:trip/items", change((o, b) => T.saveItem(db, o, null, b)));
  api.patch("/trips/:trip/items/:id", change((o, b, c) => T.saveItem(db, o, id(c), b)));
  api.delete("/trips/:trip/items/:id", change((o, _, c) => T.removeItem(db, o, id(c))));
  api.put("/trips/:trip/items/:id/booker", change((o, b, c) => T.setBooker(db, o, id(c), b)));
  api.put("/trips/:trip/items/:id/coming", change((o, b, c) => T.setComing(db, o, id(c), b)));
  api.post("/trips/:trip/questions", change((o, b) => T.askQuestion(db, o, b, at())));
  api.put("/trips/:trip/questions/:id/vote", change((o, b, c) => T.vote(db, o, id(c), b)));
  api.put("/trips/:trip/questions/:id/settled", change((o, b, c) => T.settleQuestion(db, o, id(c), b)));
  api.delete("/trips/:trip/questions/:id", change((o, _, c) => T.removeQuestion(db, o, id(c))));
  api.post("/trips/:trip/comments", change((o, b) => T.comment(db, o, b, at())));
  api.put("/trips/:trip/comments/seen", change((o, b) => T.seeComments(db, o, b)));
  api.delete("/trips/:trip/comments/:id", change((o, _, c) => T.uncomment(db, o, id(c))));
  api.post("/trips/:trip/packing", change((o, b) => T.addPacking(db, o, b)));
  api.patch("/trips/:trip/packing/:id", change((o, b, c) => T.changePacking(db, o, id(c), b)));
  api.delete("/trips/:trip/packing/:id", change((o, _, c) => T.removePacking(db, o, id(c))));
  api.put("/trips/:trip/pay", change((o, b) => T.setPay(db, o, b)));
  api.post("/trips/:trip/costs", change((o, b) => T.saveCost(db, o, null, b)));
  api.patch("/trips/:trip/costs/:id", change((o, b, c) => T.saveCost(db, o, id(c), b)));
  api.delete("/trips/:trip/costs/:id", change((o, _, c) => T.removeCost(db, o, id(c))));

  api.post("/trips/:trip/planned", change((o, b) => savePlanned(db, T.planning(o), null, b)));
  api.patch("/trips/:trip/planned/:id", change((o, b, c) => savePlanned(db, T.planning(o), id(c), b)));
  api.delete("/trips/:trip/planned/:id", change((o, _, c) => removePlanned(db, T.planning(o), id(c))));

  api.post("/trips/:trip/todos", change((o, b) => addTodo(db, o, b)));
  api.patch("/trips/:trip/todos/:id", change((o, b, c) => checkTodo(db, o, id(c), b)));
  api.delete("/trips/:trip/todos/:id", change((o, _, c) => removeTodo(db, o, id(c))));

  // What dundundun uses, with the token it was given (oauth.ts) in place of a cookie. A browser never sends one by itself.
  const appKey = (c: Context) => {
    const token = /^Bearer (.+)$/.exec(c.req.header("Authorization") ?? "")?.[1];
    const k = token ? keyForAccessToken(db, token, cfg.now(), "tasks") : undefined;
    if (!k) throw new HttpError(401, "Connect to this app again.");
    return k;
  };
  const appOn = (c: Context) => T.onTripAs(db, appKey(c), c.req.param("trip")!);
  api.get("/connected/trips", (c) => c.json({ trips: T.tripsAs(db, appKey(c)) }));
  // A POST because the app says which keys it already holds. `today` is the phone's own day.
  api.post("/connected/trips/:trip", async (c) => { appOn(c); const b = await body(c); return c.json(connectedTrip(db, appOn(c), b, typeof b.today === "string" ? b.today : dayKey(cfg.now()))); });
  api.put("/connected/trips/:trip", async (c) => { appOn(c); saveConnected(db, appOn(c), await body(c)); return c.json({ saved: true }); });
  api.delete("/connected/trips/:trip", (c) => { forgetConnected(db, appOn(c).me.id); return c.json({ disconnected: true }); });

  // Letting an app in (oauth.ts): what it's asking for, then Allow or Cancel, which both answer with where to go next.
  const asked = (b: Body) => checkAuthorize(db, b.query && typeof b.query === "object" ? (b.query as Body) : {});
  api.post("/connect", async (c) => { const r = asked(await body(c)); return c.json({ name: r.clientName, host: new URL(r.redirectUri).host, tasks: r.redirectUri.startsWith("dundundun:"), trips: T.tripsFor(db, key(c)), later: !!accountOf(db, sha256(key(c) ?? "")) }); });
  api.post("/connect/answer", async (c) => {
    const b = await body(c);
    const r = asked(b);
    if (b.allow !== true) return c.json({ redirect: denyRedirect(r) });
    if (!T.tripsFor(db, key(c)).length) throw new HttpError(401, "Open the link you were sent first, so it's clear who you are.");
    return c.json({ redirect: issueCode(db, sha256(key(c)!), r, cfg.now()) });
  });
  api.get("/trips/:trip/connections", (c) => c.json(connectionsOf(db, on(c).me.id)));
  api.delete("/trips/:trip/connections/:id", (c) => { const me = on(c).me.id; disconnect(db, me, id(c)); const left = connectionsOf(db, me); if (!left.some((x) => x.name === "dundundun")) forgetConnected(db, me); return c.json(left); });
  api.all("*", () => { throw new HttpError(404, "There's nothing here."); });

  app.route("/api", api);
  mountConnect(app, db, { https: cfg.secureCookies, now: cfg.now });
  app.get("/health", (c) => c.text("ok"));
  return app;
}
