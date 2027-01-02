import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { appLinks } from "./appLinks.ts";
import { removeTripPhoto, setTripPhoto } from "./tripPhoto.ts";
import { type DB, newToken, sha256 } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Body } from "./check.ts";
import { addPhoto, MAX_PHOTO, removePhoto, removeStay, saveAnswer, saveStay, stayIn } from "./stays.ts";
import * as T from "./trips.ts";
import { nowUsesApp } from "./answering.ts";
import * as S from "./stops.ts";
import { addSouvenir, changeSouvenir, removeSouvenir } from "./souvenirs.ts";
import * as V from "./travel.ts";
import * as P from "./pets.ts";
import * as R from "./taxis.ts";
import * as J from "./jobs.ts";
import { removePlanned, savePlanned } from "./planned.ts";
import { accountOf, askToSignIn, emailLimit, emailOf, signIn, signOut } from "./accounts.ts";
import type { Mail } from "./mail.ts";
import type { Front } from "../../shared/types.ts";
import { APP_NAME } from "../../shared/app.ts";
import { addDates, answerDates, askAgain, pickDates, removeDates } from "./dates.ts";
import { mountConnect } from "./connect.ts";
import { checkAuthorize, connectionsOf, denyRedirect, disconnect, issueCode, OAuthError } from "./oauth.ts";
import { calendarFile } from "./calendar.ts";
import { problemMails, sawNews } from "./news.ts";
import { allChanges, toldGroup, tracked } from "./changes.ts";
import { adding, addressOf, fileOf, type Inbox, receive, removeSent } from "./inbox.ts";
import { signed } from "./resendInbox.ts";
import { MOST_SHARED, shareIn, shareKey, sharer, shareTrips, TOO_MUCH } from "./sharing.ts";
import { addTicket, changeTicket, removeTicket, ticketFile, TOO_BIG } from "./tickets.ts";
import { type FindNumber, type FindPlaces, numberFinder, placeFinder } from "./places.ts";
import { type GetRates, ratesOn } from "./lookups.ts";
import { checksNow, looker, type Maps } from "./drives.ts";
import { MAX_TICKET } from "../../shared/tickets.ts";
import { addTodo, checkTodo, connectedTrip, forgetConnected, removeTodo, saveConnected } from "./todos.ts";
import { putBack, sayLeaving, takeOff } from "./off.ts";
import { deviceHere, isPushed, pushHere, type Sender, setKind, turnOff, turnOn } from "./push.ts";
import { heedZone, startHere, tryOne } from "./notify.ts";
import { dayKey, isDay } from "../../shared/dates.ts";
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
  /** Sending things in by email (inbox.ts). Left out until it's set up, and then nothing offers it. */
  inbox?: Inbox;
  /** Suggests places while somebody types (places.ts). Left out until it's set up, and then nothing offers it. */
  places?: FindPlaces;
  /** The phone number of a place that was picked from those. */
  numbers?: FindNumber;
  /** Where things are and how long the drives take (drives.ts). Left out until it's set up, and then nothing that needs a drive is said. */
  maps?: Maps;
  /** Today's exchange rates, for the rough total on Costs. Without any, each currency is added up by itself. */
  rates?: GetRates;
  /** Sends notifications (push.ts). Without it nothing offers them. */
  push?: Sender;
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
  const upTo = (most: number, said: string) => bodyLimit({ maxSize: most, onError: () => { throw new HttpError(413, said); } });
  const small = upTo(MAX_PHOTO + 1000, "That's too big to send."), forTickets = upTo(MAX_TICKET + 5000, TOO_BIG), forShared = upTo(MOST_SHARED, TOO_MUCH);
  api.use("*", (c, next) => (/\/trips\/[^/]+\/tickets$/.test(c.req.path) ? forTickets : /\/shared\/trips\//.test(c.req.path) ? forShared : small)(c, next));

  const key = (c: Context) => getCookie(c, COOKIE);
  // Every page says which time zone it's in, so notifications and the morning's email go by the clock where that phone is now.
  api.use(async (c, next) => {
    const k = key(c), zone = c.req.header("X-Zone");
    if (k && zone) heedZone(db, sha256(k), zone, cfg.now());
    await next();
  });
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
  /** Someone who isn't coming anymore too. Only for seeing and settling what they owe. */
  const onOrOff = (c: Context) => T.onTrip(db, key(c), c.req.param("trip")!, "allow");
  /** Sends an email without making anyone wait for it. */
  /** Whether a planner is told with a notification, and so not by email too. */
  const pushed = (person: string) => isPushed(db, cfg.push, person, "planner");
  const mailLater = (m: Mail) => void cfg.send(m).catch((e) => console.error(e));
  const drives = looker(db, cfg.maps, cfg.now);
  const view = (o: T.Me) => {
    const v = { ...T.tripView(db, o), sendsIn: !!cfg.inbox, findsPlaces: !!cfg.places, push: pushHere(db, cfg.push, o) };
    // Nobody waits for a drive to be looked up. The page asks again in a moment (`looking`).
    const looking = !o.person.off_at && drives.ready() && checksNow(db, v, cfg.now()).missing.length > 0;
    if (looking) void drives.look(v);
    return { ...v, looking, ...(cfg.maps ? {} : { unsure: undefined, home: undefined }) };
  };
  /** A change to a trip, answered with the trip as it is now, so the screen always shows what was saved. */
  const change = (fn: (on: T.Me, b: Body, c: Context) => unknown, who = on) => async (c: Context) => {
    who(c);
    const b = c.req.method === "DELETE" ? {} : await body(c), o = who(c);
    tracked(db, o, at(), () => fn(o, b, c));
    return c.json(view(who(c)));
  };
  const id = (c: Context) => c.req.param("id")!;
  const sendFile = (c: Context, f: { name: string; type: string; bytes: Uint8Array }, headers: Record<string, string> = {}) =>
    c.body(new Uint8Array(f.bytes), 200, { "Content-Type": f.type, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`, "X-Content-Type-Options": "nosniff", ...headers });
  /** Who something that was sent in is for, when it's one person: then what came with it is only theirs. */
  const onlyOne = (who: unknown) => (Array.isArray(who) && who.length === 1 ? String(who[0]) : null);
  const findPlaces = cfg.places && placeFinder(db, cfg.places), findNumber = cfg.numbers && numberFinder(cfg.numbers), rates = ratesOn(db, cfg.rates);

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
  api.post("/enter", async (c) => { const b = await body(c); return c.json(T.enter(db, newKey(c), b, at())); });
  api.post("/group", async (c) => c.json(T.lookAtGroupLink(db, key(c), await body(c))));
  api.post("/join", async (c) => { const b = await body(c); return c.json(T.joinByGroupLink(db, newKey(c), b, at())); });

  // Someone who was down as not using the app, and has the trip open. A child who only looks is still a child.
  api.get("/trips/:trip", (c) => { const o = onOrOff(c); if (o.person.app === "no") nowUsesApp(db, o); return c.json(view(o)); });
  // A planner looking as somebody else. Nothing is marked as opened or seen.
  const looking = (c: Context) => T.lookingAs(on(c), id(c));
  api.get("/trips/:trip/as/:id", (c) => c.json(view(looking(c))));
  api.get("/trips/:trip/as/:id/changes", (c) => c.json(allChanges(db, looking(c))));
  api.patch("/trips/:trip", change((o, b) => T.changeTrip(db, T.planning(o), b)));
  api.delete("/trips/:trip", (c) => { T.removeTrip(db, on(c)); return c.json({ deleted: true }); });
  api.post("/trips/:trip/switch", change((o, b, c) => T.switchTo(db, key(c)!, o, b, at())));
  api.get("/trips/:trip/calendar.ics", (c) => {
    const trip = view(on(c));
    return c.body(calendarFile(trip, cfg.now(), "file"), 200, { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="trip.ics"' });
  });

  api.put("/trips/:trip/calendar", change((o, b) => T.setCalendar(db, o, b.on === true)));
  // The one link of somebody's own that's in an address, because that's all a calendar can read. It only shows their days, without what gets anyone in.
  api.get("/calendar/:file{[\\w-]+\\.ics}", (c) => c.body(calendarFile(view(T.onTripByCalendar(db, c.req.param("file").slice(0, -4))), cfg.now(), "link"), 200, { "Content-Type": "text/calendar; charset=utf-8" }));

  api.post("/trips/:trip/dates", change((o, b) => addDates(db, T.planning(o), b, at())));
  api.put("/trips/:trip/dates/answers", change((o, b) => answerDates(db, o, b, at())));
  api.post("/trips/:trip/dates/again", change((o) => askAgain(db, T.planning(o))));
  api.post("/trips/:trip/dates/:id/pick", change((o, b, c) => pickDates(db, T.planning(o), id(c), b.movePlan === true)));
  api.delete("/trips/:trip/dates/:id", change((o, _, c) => removeDates(db, T.planning(o), id(c))));

  api.post("/trips/:trip/people", change((o, b) => T.addPerson(db, T.planning(o), b)));
  api.patch("/trips/:trip/people/:id", change((o, b, c) => T.changePerson(db, o, id(c), b, at())));
  // A page from before they could be kept sends this, and nothing about the costs, so they still pay for all of them.
  api.delete("/trips/:trip/people/:id", change((o, _, c) => takeOff(db, o, id(c), {}, at())));
  api.post("/trips/:trip/people/:id/off", change((o, b, c) => takeOff(db, o, id(c), b, at())));
  api.post("/trips/:trip/people/:id/back", change((o, _, c) => putBack(db, o, id(c))));
  api.put("/trips/:trip/leaving", change((o, b) => sayLeaving(db, o, b, cfg.url, pushed).forEach(mailLater)));
  api.put("/trips/:trip/people/:id/link-sent", change((o, b, c) => T.markLinkSent(db, o, id(c), b, at())));
  api.post("/trips/:trip/people/:id/link", change((o, _, c) => T.freshLink(db, key(c)!, o, id(c))));

  // Notifications, on the phone or computer that's asking. It's on for every trip that opens there.
  api.put("/trips/:trip/push", change((o, b) => { turnOn(db, cfg.push, o, b, at()); startHere(db, deviceHere(db, o.keyHash!)!, cfg.now()); }));
  api.patch("/trips/:trip/push", change((o, b) => setKind(db, o, b)));
  api.delete("/trips/:trip/push", change((o) => turnOff(db, o.keyHash!)));
  api.post("/trips/:trip/push/try", async (c) => {
    const o = on(c);
    if (!cfg.push) throw new HttpError(404, "Notifications aren't set up here.");
    await tryOne(db, cfg.push, o, deviceHere(db, o.keyHash!), cfg.url);
    return c.json(view(on(c)));
  });

  const ids = (o: T.Me) => new Set(o.people.map((p) => p.id));
  api.post("/trips/:trip/stays", async (c) => { const o = T.planning(on(c)); const b = await body(c); const made = tracked(db, o, at(), () => adding(db, o, b.sent, "stay", null, () => saveStay(db, o.trip.id, null, b, ids(o), at()))); return c.json({ made, trip: view(on(c)) }); });
  api.patch("/trips/:trip/stays/:id", change((o, b, c) => adding(db, T.planning(o), b.sent, "stay", null, () => saveStay(db, o.trip.id, id(c), b, ids(o), at()))));
  api.delete("/trips/:trip/stays/:id", change((o, _, c) => removeStay(db, T.planning(o).trip.id, id(c))));
  api.put("/trips/:trip/stays/:id/answers", change((o, b, c) => {
    const when = at(), { parts, whose } = saveAnswer(db, o, id(c), b, when);
    // Not waited for: their answer is saved whether or not anyone can be told.
    for (const { mail, unsent } of problemMails(db, o, whose, id(c), stayIn(db, o.trip.id, id(c)).facts, parts, cfg.url, when, pushed)) void cfg.send(mail).catch((e) => { console.error(e); unsent(); });
  }));
  api.put("/trips/:trip/news/seen", change((o, b) => sawNews(db, o, b)));
  api.get("/trips/:trip/changes", (c) => c.json(allChanges(db, on(c))));
  api.put("/trips/:trip/changes/told", change((o, b) => toldGroup(db, o, b, at())));
  api.post("/trips/:trip/stays/:id/photos", async (c) => {
    const o = T.planning(on(c));
    addPhoto(db, o.trip.id, id(c), c.req.query("kind"), c.req.query("room"), Buffer.from(await c.req.arrayBuffer()));
    return c.json(view(on(c)));
  });
  const photo = (o: T.Me, photoId: string) => {
    // The trip's own picture is at the same address as a place's, so the phone keeps it the same way.
    const own = db.prepare("SELECT type, bytes FROM trip_photos WHERE id = ? AND trip_id = ?").get(photoId, o.trip.id) as { type: string; bytes: Uint8Array } | undefined;
    if (own) return own;
    const p = db.prepare("SELECT p.id, p.stay_id, p.type, p.bytes FROM photos p JOIN stays s ON s.id = p.stay_id WHERE p.id = ? AND s.trip_id = ?").get(photoId, o.trip.id) as { id: string; stay_id: string; type: string; bytes: Uint8Array } | undefined;
    if (!p || (!o.me.planner && !stayIn(db, o.trip.id, p.stay_id).facts.shown)) throw new HttpError(404, "That picture isn't here anymore.");
    return p;
  };
  // A picture never changes under its id, so a phone keeps it, and has it with no signal.
  api.get("/trips/:trip/photos/:id", (c) => { const p = photo(on(c), id(c)); return c.body(new Uint8Array(p.bytes), 200, { "Content-Type": p.type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" }); });
  api.delete("/trips/:trip/photos/:id", change((o, _, c) => removePhoto(db, T.planning(o).trip.id, id(c))));
  api.post("/trips/:trip/photo", async (c) => {
    T.planning(on(c));
    const bytes = Buffer.from(await c.req.arrayBuffer());
    // Asked again: they may have stopped planning while it was being sent.
    setTripPhoto(db, T.planning(on(c)).trip.id, bytes, c.req.query("at"));
    return c.json(view(on(c)));
  });
  api.delete("/trips/:trip/photo", change((o) => removeTripPhoto(db, T.planning(o).trip.id)));

  // A form and not JSON, because the file comes with what it's for.
  api.post("/trips/:trip/tickets", async (c) => {
    const o = on(c), form = await c.req.formData().catch(() => null), file = form?.get("file");
    if (!form || !(file instanceof File)) throw new HttpError(400, "Pick a PDF or a picture first.");
    const b = Object.fromEntries(["item", "stay", "person", "title"].map((k) => [k, form.get(k) ?? undefined])), bytes = Buffer.from(await file.arrayBuffer());
    tracked(db, o, at(), () => void addTicket(db, o, b, { name: file.name, bytes }));
    return c.json(view(on(c)));
  });
  api.patch("/trips/:trip/tickets/:id", change((o, b, c) => changeTicket(db, o, id(c), b)));
  api.delete("/trips/:trip/tickets/:id", change((o, _, c) => removeTicket(db, o, id(c))));
  // Like a picture, a file never changes under its id, so a phone keeps it.
  api.get("/trips/:trip/tickets/:id", (c) => sendFile(c, ticketFile(db, on(c), id(c)), { "Cache-Control": "private, max-age=31536000, immutable" }));

  // A POST, so that what's typed isn't in an address, and no phone keeps the answer.
  api.post("/trips/:trip/places", async (c) => {
    const o = on(c), b = await body(c);
    if (!findPlaces) throw new HttpError(404, "Looking for places isn't set up here.");
    return c.json({ places: await findPlaces(o, b, cfg.now()) });
  });
  api.post("/trips/:trip/places/number", async (c) => {
    on(c);
    const b = await body(c);
    return c.json({ phone: findNumber ? await findNumber(b) : "" });
  });
  api.get("/rates", async (c) => c.json({ rates: await rates(cfg.now()) }));

  // Something sent in by email is a planner's to add, idea or not.
  api.put("/trips/:trip/days/:day", change((o, b, c) => S.setDayNote(db, T.planning(o), c.req.param("day")!, b)));
  api.post("/trips/:trip/stops", change((o, b) => void S.saveStop(db, T.planning(o), null, b)));
  api.patch("/trips/:trip/stops/:id", change((o, b, c) => void S.saveStop(db, T.planning(o), id(c), b)));
  api.delete("/trips/:trip/stops/:id", change((o, _, c) => S.removeStop(db, T.planning(o), id(c))));
  api.post("/trips/:trip/items", change((o, b) => adding(db, b.sent ? T.planning(o) : o, b.sent, "item", onlyOne(b.who), () => {
    const made = T.saveItem(db, o, null, b);
    if (b.sent && Array.isArray(b.who)) for (const person of b.who) T.setComing(db, o, made, { person, coming: true });
    return made;
  })));
  api.post("/trips/:trip/items/check", async (c) => {
    const o = T.planning(on(c)), b = await body(c);
    return c.json(await T.checkItem(db, o, typeof b.id === "string" ? b.id : null, b, (v) => drives.lookFor(v, 5000)));
  });
  api.put("/trips/:trip/fine", change((o, b) => T.sayFine(db, T.planning(o), b)));
  api.patch("/trips/:trip/items/:id", change((o, b, c) => T.saveItem(db, o, id(c), b)));
  api.delete("/trips/:trip/items/:id", change((o, _, c) => T.removeItem(db, o, id(c))));
  api.put("/trips/:trip/items/:id/booker", change((o, b, c) => J.setBooker(db, o, id(c), b)));
  api.put("/trips/:trip/items/:id/booked", change((o, b, c) => J.sayBooked(db, o, id(c), b)));
  api.put("/trips/:trip/items/:id/coming", change((o, b, c) => T.setComing(db, o, id(c), b)));
  api.post("/trips/:trip/questions", change((o, b) => T.askQuestion(db, o, b, at())));
  api.put("/trips/:trip/questions/:id/vote", change((o, b, c) => T.vote(db, o, id(c), b)));
  api.put("/trips/:trip/questions/:id/settled", change((o, b, c) => T.settleQuestion(db, o, id(c), b)));
  api.delete("/trips/:trip/questions/:id", change((o, _, c) => T.removeQuestion(db, o, id(c))));
  api.post("/trips/:trip/comments", change((o, b) => T.comment(db, o, b, at())));
  api.put("/trips/:trip/comments/seen", change((o, b) => T.seeComments(db, o, b)));
  api.delete("/trips/:trip/comments/:id", change((o, _, c) => T.uncomment(db, o, id(c))));
  api.put("/trips/:trip/travel/:id", change((o, b, c) => V.setTravel(db, o, id(c), b)));
  api.post("/trips/:trip/cars", change((o, b) => V.saveCar(db, o, null, b, cfg.now())));
  api.patch("/trips/:trip/cars/:id", change((o, b, c) => V.saveCar(db, o, id(c), b, cfg.now())));
  api.delete("/trips/:trip/cars/:id", change((o, _, c) => V.removeCar(db, o, id(c))));
  api.post("/trips/:trip/pets", change((o, b) => P.savePet(db, o, null, b)));
  api.patch("/trips/:trip/pets/:id", change((o, b, c) => P.savePet(db, o, id(c), b)));
  api.delete("/trips/:trip/pets/:id", change((o, _, c) => P.removePet(db, o, id(c))));
  api.put("/trips/:trip/pets/:id/good", change((o, b, c) => P.sayGood(db, o, id(c), b)));
  // A ride itself is on the plan, and goes through /items.
  api.post("/trips/:trip/taxis", change((o, b) => R.saveTaxi(db, o, null, b)));
  api.patch("/trips/:trip/taxis/:id", change((o, b, c) => R.saveTaxi(db, o, id(c), b)));
  api.delete("/trips/:trip/taxis/:id", change((o, _, c) => R.removeTaxi(db, o, id(c))));
  api.put("/trips/:trip/cars/:id/riding", change((o, b, c) => V.setRiding(db, o, id(c), b, cfg.now())));
  api.post("/trips/:trip/packing", change((o, b) => T.addPacking(db, o, b)));
  api.patch("/trips/:trip/packing/:id", change((o, b, c) => T.changePacking(db, o, id(c), b)));
  api.delete("/trips/:trip/packing/:id", change((o, _, c) => T.removePacking(db, o, id(c))));
  api.post("/trips/:trip/jobs", change((o, b) => J.addJob(db, o, b, at())));
  api.put("/trips/:trip/jobs/seen", change((o, b) => J.sawJobs(db, o, b, at())));
  api.patch("/trips/:trip/jobs/:id", change((o, b, c) => J.changeJob(db, o, id(c), b, at())));
  api.put("/trips/:trip/jobs/:id/done", change((o, b, c) => J.doJob(db, o, id(c), b)));
  api.delete("/trips/:trip/jobs/:id", change((o, _, c) => J.removeJob(db, o, id(c))));
  api.post("/trips/:trip/souvenirs", change((o, b) => addSouvenir(db, o, b)));
  api.patch("/trips/:trip/souvenirs/:id", change((o, b, c) => changeSouvenir(db, o, id(c), b)));
  api.delete("/trips/:trip/souvenirs/:id", change((o, _, c) => removeSouvenir(db, o, id(c))));
  api.put("/trips/:trip/pay", change((o, b) => T.setPay(db, o, b), onOrOff));
  api.post("/trips/:trip/costs", change((o, b) => T.saveCost(db, o, null, b), onOrOff));
  api.patch("/trips/:trip/costs/:id", change((o, b, c) => T.saveCost(db, o, id(c), b)));
  api.delete("/trips/:trip/costs/:id", change((o, _, c) => T.removeCost(db, o, id(c))));

  api.put("/trips/:trip/purse", change((o, b) => T.shareMoney(db, o, b)));
  api.post("/trips/:trip/planned", change((o, b) => savePlanned(db, T.planning(o), null, b)));
  api.patch("/trips/:trip/planned/:id", change((o, b, c) => savePlanned(db, T.planning(o), id(c), b)));
  api.delete("/trips/:trip/planned/:id", change((o, _, c) => removePlanned(db, T.planning(o), id(c))));

  api.get("/trips/:trip/inbox", (c) => { const o = on(c); return c.json({ address: cfg.inbox ? addressOf(db, o, cfg.inbox.domain) : null }); });
  // Saved as a contact, so typing the app's name fills the address in.
  api.get("/trips/:trip/inbox.vcf", (c) => {
    const o = on(c);
    if (!cfg.inbox) throw new HttpError(404, "There's nothing here.");
    // The trip is in the contact's name too, so two trips' contacts can be told apart. An iPhone takes the name from N alone.
    const name = `${APP_NAME}: ${o.trip.title}`.replace(/[\\,;]/g, "\\$&").replace(/\s+/g, " ");
    const card = ["BEGIN:VCARD", "VERSION:3.0", `N:;${name};;;`, `FN:${name}`, `ORG:${APP_NAME}`, `EMAIL;TYPE=INTERNET:${addressOf(db, o, cfg.inbox.domain)}`, "END:VCARD", ""].join("\r\n");
    return c.body(card, 200, { "Content-Type": "text/vcard; charset=utf-8", "Content-Disposition": `attachment; filename="${APP_NAME}.vcf"` });
  });
  api.delete("/trips/:trip/sent/:id", change((o, _, c) => removeSent(db, o, id(c), c.req.query("draft"))));
  api.get("/trips/:trip/sent-files/:id", (c) => sendFile(c, fileOf(db, on(c), id(c))));
  api.post("/trips/:trip/todos", change((o, b) => addTodo(db, o, b)));
  api.patch("/trips/:trip/todos/:id", change((o, b, c) => checkTodo(db, o, id(c), b)));
  api.delete("/trips/:trip/todos/:id", change((o, _, c) => removeTodo(db, o, id(c))));

  // Sharing from another app on an iPhone. The app gets the key with its cookie, and the card it's for has only the key. `today` is the phone's own day.
  api.put("/share-key", (c) => c.json({ key: cfg.inbox ? shareKey(db, key(c)) : null }));
  api.get("/shared/trips", (c) => { const today = c.req.query("today"); return c.json(shareTrips(db, sharer(db, c.req.header("Authorization")), isDay(today) ? today : dayKey(cfg.now()))); });
  api.post("/shared/trips/:trip", async (c) => {
    const who = sharer(db, c.req.header("Authorization"));
    if (!cfg.inbox) throw new HttpError(404, "Nothing can be sent in here.");
    const form = await c.req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "That didn't arrive whole. Try again.");
    const files = await Promise.all(form.getAll("file").filter((f) => f instanceof File).map(async (f) => ({ name: f.name || "File", bytes: Buffer.from(await f.arrayBuffer()) })));
    const { reading } = shareIn(db, cfg.inbox, who, c.req.param("trip"), { id: form.get("id"), text: form.get("text"), files }, { url: cfg.url, now: cfg.now() });
    void reading.catch((e) => console.error(e));
    return c.json({ sent: true });
  });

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
  api.put("/connected/trips/:trip", async (c) => { appOn(c); const b = await body(c), o = appOn(c); tracked(db, o, at(), () => saveConnected(db, o, b)); return c.json({ saved: true }); });
  api.delete("/connected/trips/:trip", (c) => { forgetConnected(db, appOn(c).me.id); return c.json({ disconnected: true }); });

  // Letting an app in (oauth.ts): what it's asking for, then Allow or Cancel, which both answer with where to go next.
  const asked = (b: Body) => checkAuthorize(db, b.query && typeof b.query === "object" ? (b.query as Body) : {});
  api.post("/connect", async (c) => { const r = asked(await body(c)); return c.json({ name: r.clientName, host: new URL(r.redirectUri).host, tasks: r.redirectUri.startsWith("dundundun:"), trips: T.tripsFor(db, key(c)).filter((t) => !t.off), later: !!accountOf(db, sha256(key(c) ?? "")) }); });
  api.post("/connect/answer", async (c) => {
    const b = await body(c);
    const r = asked(b);
    if (b.allow !== true) return c.json({ redirect: denyRedirect(r) });
    if (!T.tripsFor(db, key(c)).some((t) => !t.off)) throw new HttpError(401, "Open the link you were sent first, so it's clear who you are.");
    return c.json({ redirect: issueCode(db, sha256(key(c)!), r, cfg.now()) });
  });
  api.get("/trips/:trip/connections", (c) => c.json(connectionsOf(db, on(c).me.id)));
  api.delete("/trips/:trip/connections/:id", (c) => { const me = on(c).me.id; disconnect(db, me, id(c)); const left = connectionsOf(db, me); if (!left.some((x) => x.name === "dundundun")) forgetConnected(db, me); return c.json(left); });
  api.all("*", () => { throw new HttpError(404, "There's nothing here."); });

  app.route("/api", api);
  // Resend's webhook. It isn't under /api: it comes from their server, with no cookie, and proves itself by its signature.
  app.post("/inbound/resend", bodyLimit({ maxSize: 200_000 }), async (c) => {
    if (!cfg.inbox) return c.text("Not set up", 404);
    const raw = await c.req.text();
    if (!signed(cfg.inbox.secret, { id: c.req.header("svix-id"), timestamp: c.req.header("svix-timestamp"), signature: c.req.header("svix-signature") }, raw, cfg.now())) return c.text("Bad signature", 401);
    const event = JSON.parse(raw) as { type?: string; data?: { email_id?: string } };
    if (event.type !== "email.received" || !event.data?.email_id) return c.text("ok");
    // Answered once it's saved. A failure before that is a 500, so Resend sends it again. Reading goes on by itself.
    const { reading } = await receive(db, cfg.inbox, event.data.email_id, { url: cfg.url, now: cfg.now(), send: cfg.send });
    void reading.catch((e) => console.error(e));
    return c.text("ok");
  });
  mountConnect(app, db, { https: cfg.secureCookies, now: cfg.now, url: cfg.url, mail: mailLater, rates, places: findPlaces, look: drives.lookFor, pushed });
  app.get("/health", (c) => c.text("ok"));
  app.get("/.well-known/apple-app-site-association", (c) => c.json(appLinks));
  return app;
}
