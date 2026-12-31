import { generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders } from "node:http2";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { type Browser, device, fakePush, HOST, setup, trip } from "./helpers.ts";
import { teller } from "../src/notify.ts";
import { ownKeys, pushSender } from "../src/push.ts";
import { Apple } from "../src/apple.ts";
import { openDb } from "../src/db.ts";
import { momentIn } from "../../shared/dates.ts";
import { noticesFor } from "../../shared/notify.ts";

const HOME = "America/New_York";
/** The coast (July 10 to 17), with a pretend push service. It's noon on March 1 for everyone. `pass` lets time go by, a minute at a time as the server does. */
async function pushed() {
  const fake = fakePush(), t = await trip({ push: fake.push });
  const tell = teller(t.db, { push: fake.push, send: async (m) => t.mail.push(m), url: HOST, now: () => t.clock.now });
  const at = (day: string, time: string, zone = HOME) => { t.clock.now = momentIn(zone, day, time); };
  at("2027-03-01", "12:00");
  const pass = async (minutes = 3) => { for (let n = 0; n < minutes; n++) { t.clock.now = new Date(t.clock.now.getTime() + 60_000); await tell(); } return fake.got(); };
  const on = (b: Browser, name: string, zone = HOME) => b.ok("PUT", `${t.T}/push`, device(name, zone));
  const job = async (who: string | null, title = "Ask about parking", day: string | null = null) => { const v = await t.robin.ok("POST", `${t.T}/jobs`, { title, who, day }); return v.jobs.find((j: { title: string }) => j.title === title).id as string; };
  const words = (list: { title: string; body: string }[]) => list.map((p) => [p.title, ...p.body.split("\n")]);
  return { ...t, ...fake, tell, at, pass, on, job, words };
}

describe("something that needs you", () => {
  it("is told once, a moment later, and opens where it is", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    const id = await t.house({ title: "Dune cabin" });
    expect(await t.pass(1)).toEqual([]);
    const got = await t.pass();
    expect(t.words(got)).toEqual([["New place to look at: Dune cabin", "See if it's right for you."]]);
    expect(got[0]).toMatchObject({ to: "https://push.example.com/pat", url: `${HOST}/#/t/${t.id}/look/${id}` });
    expect(await t.pass(10)).toEqual([]);
  });
  it("isn't told once it's been dealt with, or put back", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    const id = await t.job(t.ids.pat);
    await t.pass(1);
    await t.robin.ok("DELETE", `${t.T}/jobs/${id}`);
    expect(await t.pass(5)).toEqual([]);
  });
  it("says nothing about what was there before they were turned on", async () => {
    const t = await pushed();
    await t.house();
    await t.on(t.pat, "pat");
    expect(await t.pass(5)).toEqual([]);
    await t.house({ title: "Red house" });
    expect((await t.pass()).map((p) => p.title)).toEqual(["New place to look at: Red house"]);
  });
  it("gives a job with its day and who gave it, and says it again the day before", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    await t.job(t.ids.pat, "Ask about parking", "2027-03-09");
    expect(t.words(await t.pass())).toEqual([["Your job: Ask about parking", "By Tuesday, March 9", "Robin gave it to you"]]);
    t.at("2027-03-07", "12:00");
    expect(await t.pass()).toEqual([]);
    // Not at midnight, when that day starts.
    t.at("2027-03-08", "00:01");
    expect(await t.pass()).toEqual([]);
    t.at("2027-03-08", "08:00");
    expect(t.words(await t.pass())).toEqual([["Due tomorrow: Ask about parking", "By Tuesday, March 9"]]);
    expect(await t.pass(5)).toEqual([]);
  });
  it("says a job that's due tomorrow once, when it's given that day", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    await t.job(t.ids.pat, "Ask about parking", "2027-03-02");
    expect((await t.pass(8)).map((p) => p.title)).toEqual(["Your job: Ask about parking"]);
  });
  it("waits for the morning on the phone's own clock", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat", "Asia/Tokyo");
    await t.on(t.lee, "lee");
    t.at("2027-03-01", "10:00");
    await t.house();
    // It's midnight in Tokyo.
    expect((await t.pass()).map((p) => p.to)).toEqual(["https://push.example.com/lee"]);
    t.at("2027-03-02", "08:00", "Asia/Tokyo");
    expect((await t.pass()).map((p) => p.to)).toEqual(["https://push.example.com/pat"]);
  });
  it("goes by where the phone is now", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    await t.pat.raw("GET", t.T, undefined, { "X-Zone": "Asia/Tokyo" });
    await t.house();
    expect(await t.pass()).toEqual([]);
    await t.pat.raw("GET", t.T, undefined, { "X-Zone": "Nowhere/Real" });
    t.at("2027-03-02", "08:00", "Asia/Tokyo");
    expect(await t.pass()).toHaveLength(1);
  });
  it("isn't told to a child, someone who doesn't use the app, or someone who's been taken off", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    await t.on(t.lee, "lee");
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { app: "child" });
    await t.robin.ok("DELETE", `${t.T}/people/${t.ids.lee}`);
    await t.house();
    expect(await t.pass(5)).toEqual([]);
    expect((await t.pat.call("PUT", `${t.T}/push`, device("pat"))).status).toBe(403);
  });
});

describe("a phone or computer", () => {
  it("gets none after signing out, or once its link has been replaced", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    await t.on(t.lee, "lee");
    await t.pat.ok("POST", "/sign-out", {});
    await t.robin.ok("POST", `${t.T}/people/${t.ids.lee}/link`, {});
    await t.house();
    expect(await t.pass(5)).toEqual([]);
  });
  it("is told by the name it goes by now, when it's opened as somebody else", async () => {
    const t = await pushed(), again = t.browser();
    await t.on(t.pat, "one");
    await again.ok("POST", "/enter", { token: t.people[2].token });
    await t.on(again, "one");
    await t.job(t.ids.pat, "Pat's");
    await t.job(t.ids.lee, "Lee's");
    expect((await t.pass()).map((p) => p.title)).toEqual(["Your job: Lee's"]);
    expect((await t.view(t.pat)).push).toMatchObject({ on: false });
  });
  it("says which trip it is once there's more than one, and is on for all of them", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    await t.pat.ok("POST", "/trips", { title: "The lake", startsOn: "2027-08-01", endsOn: "2027-08-03", name: "Pat", others: ["Kim"] });
    await t.pass(1);
    await t.house();
    expect(t.words(await t.pass())).toEqual([["New place to look at: Blue house", "See if it's right for you.", "The coast"]]);
  });
  it("only gets the kinds it wants, and turning one back on doesn't bring what it missed", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    expect((await t.pat.ok("PATCH", `${t.T}/push`, { kind: "you", on: false })).push).toEqual({ key: "the-key", app: true, on: true, off: ["you"] });
    await t.house();
    expect(await t.pass()).toEqual([]);
    await t.pat.ok("PATCH", `${t.T}/push`, { kind: "you", on: true });
    expect(await t.pass()).toEqual([]);
    expect((await t.pat.call("PATCH", `${t.T}/push`, { kind: "all", on: true })).status).toBe(400);
    expect((await t.lee.call("PATCH", `${t.T}/push`, { kind: "you", on: true })).status).toBe(409);
  });
  it("is forgotten when it's gone, and tried again when the service is down", async () => {
    const t = await pushed();
    await t.on(t.pat, "pat");
    t.state.down = true;
    const error = console.error; console.error = () => {};
    await t.house();
    await t.pass();
    console.error = error;
    t.state.down = false;
    expect(await t.pass(1)).toHaveLength(1);
    t.state.gone.add("https://push.example.com/pat");
    await t.house({ title: "Red house" });
    expect(await t.pass()).toEqual([]);
    expect((await t.view(t.pat)).push).toMatchObject({ on: false });
  });
  it("can be turned off, and sent one to try", async () => {
    const t = await pushed();
    expect((await t.pat.call("POST", `${t.T}/push/try`, {})).status).toBe(409);
    await t.on(t.pat, "pat");
    await t.pat.ok("POST", `${t.T}/push/try`, {});
    expect(t.got()).toMatchObject([{ title: "Notifications work here", to: "https://push.example.com/pat" }]);
    expect((await t.pat.ok("DELETE", `${t.T}/push`)).push).toMatchObject({ on: false });
    await t.house();
    expect(await t.pass()).toEqual([]);
  });
  it("can be the iPhone app, once there's a key from Apple", async () => {
    const t = await pushed(), token = "ab".repeat(32);
    await t.pat.ok("PUT", `${t.T}/push`, { iphone: token, zone: HOME });
    await t.house();
    expect(await t.pass()).toMatchObject([{ to: token }]);
    expect((await t.pat.call("PUT", `${t.T}/push`, { iphone: "not one", zone: HOME })).status).toBe(400);
    const without = fakePush(false), s = await trip({ push: without.push });
    expect((await s.view(s.pat)).push).toMatchObject({ app: false });
    expect((await s.pat.call("PUT", `${s.T}/push`, { iphone: token, zone: HOME })).status).toBe(409);
  });
  it("can't send them somewhere private", async () => {
    const t = await pushed();
    for (const endpoint of ["http://push.example.com/a", "https://127.0.0.1/a", "https://[::1]/a", "https://10.0.0.5/a", "https://push.example.com:8080/a", "nonsense"]) expect((await t.pat.call("PUT", `${t.T}/push`, { ...device("a"), endpoint })).status).toBe(400);
  });
  it("isn't offered them by a server that can't send any", async () => {
    const t = await trip();
    expect((await t.view(t.pat)).push).toBeUndefined();
    expect((await t.pat.call("PUT", `${t.T}/push`, device("pat"))).status).toBe(404);
  });
});

describe("plans that change", () => {
  const dinner = { kind: "eat", title: "Dinner", day: "2027-07-12", at: "18:00" };
  async function onTheTrip() {
    const t = await pushed();
    const add = async (facts: object) => ((await t.robin.ok("POST", `${t.T}/items`, facts)) as { items: { id: string; title: string }[] }).items.at(-1)!.id;
    const soon = await add(dinner), later = await add({ ...dinner, title: "Boat trip", day: "2027-07-15", at: "09:00" });
    await t.pat.ok("PUT", `${t.T}/news/seen`, { thing: "all", upTo: t.clock.now.toISOString() });
    t.at("2027-07-12", "12:00");
    await t.on(t.pat, "pat");
    await t.on(t.robin, "robin");
    return { ...t, add, soon, later };
  }
  it("are told for today and tomorrow, to everyone but whoever did it", async () => {
    const t = await onTheTrip();
    await t.robin.ok("PATCH", `${t.T}/items/${t.soon}`, { at: "19:30" });
    await t.robin.ok("PATCH", `${t.T}/items/${t.later}`, { at: "10:00" });
    const got = await t.pass(5);
    expect(t.words(got)).toEqual([["Dinner is at 7:30 PM", "It was at 6:00 PM", "Robin changed it"]]);
    expect(got[0]).toMatchObject({ to: "https://push.example.com/pat", url: `${HOST}/#/t/${t.id}/item/${t.soon}` });
  });
  it("come as one when they're close together", async () => {
    const t = await onTheTrip();
    await t.robin.ok("PATCH", `${t.T}/items/${t.soon}`, { at: "19:30" });
    await t.pass(1);
    await t.add({ ...dinner, title: "Ice cream", at: "21:00" });
    const got = await t.pass(5);
    expect(got.map((p) => p.title)).toEqual(["2 things changed on the plan"]);
    expect(got[0].body.split("\n").sort()).toEqual(["Dinner is at 7:30 PM", expect.stringContaining("Ice cream")]);
    expect(await t.pass(5)).toEqual([]);
  });
  it("aren't told once they're put back", async () => {
    const t = await onTheTrip();
    await t.robin.ok("PATCH", `${t.T}/items/${t.soon}`, { at: "19:30" });
    await t.pass(1);
    await t.robin.ok("PATCH", `${t.T}/items/${t.soon}`, { at: "18:00" });
    expect(await t.pass(5)).toEqual([]);
  });
  it("wake nobody, but for what's that morning", async () => {
    const t = await onTheTrip();
    t.at("2027-07-14", "23:00");
    await t.robin.ok("PATCH", `${t.T}/items/${t.later}`, { at: "07:00" });
    await t.add({ ...dinner, title: "Bonfire", day: "2027-07-15", at: "20:00" });
    expect((await t.pass(5)).map((p) => p.title)).toEqual([expect.stringContaining("Boat trip")]);
    t.at("2027-07-15", "08:00");
    expect((await t.pass(5)).map((p) => p.title)).toEqual([expect.stringContaining("Bonfire")]);
  });
  it("never say a door code or a confirmation number", async () => {
    const t = await onTheTrip();
    await t.robin.ok("PATCH", `${t.T}/items/${t.soon}`, { at: "19:30", confirmation: "XK29QT", note: "The code is 4471" });
    expect(JSON.stringify(await t.pass(5))).not.toMatch(/XK29QT|4471/);
  });
});

describe("a planner", () => {
  it("hears that nobody is doing a job, and not why", async () => {
    const t = await pushed();
    const id = await t.job(t.ids.pat);
    await t.on(t.robin, "robin");
    await t.on(t.lee, "lee");
    await t.pat.ok("PATCH", `${t.T}/jobs/${id}`, { who: null, cant: "I'm having surgery" });
    const got = await t.pass(5);
    expect(t.words(got)).toEqual([["Nobody is doing this: Ask about parking", "Pat gave it back"]]);
    expect(got[0].to).toBe("https://push.example.com/robin");
  });
  it("hears once that part of a place doesn't work for someone, and not which, and gets no email", async () => {
    const t = await pushed(), id = await t.house({ title: "Dune cabin" });
    t.db.prepare("INSERT INTO accounts (id, email, created_at) VALUES ('r', 'robin@example.com', '2027-01-01')").run();
    t.db.prepare("UPDATE people SET account_id = 'r' WHERE id = ?").run(t.ids.robin);
    await t.on(t.robin, "robin");
    await t.answer(t.lee, id, "stairs", "no", "My knee");
    await t.answer(t.lee, id, "room", "unsure");
    const got = await t.pass(5);
    expect(t.words(got)).toEqual([["Part of Dune cabin doesn't work for Lee", "Open it to see what."]]);
    expect(JSON.stringify(got)).not.toMatch(/knee|stairs/);
    expect(t.mail).toEqual([]);
    // Without that kind here, the email comes as it did before.
    await t.robin.ok("PATCH", `${t.T}/push`, { kind: "planner", on: false });
    await t.answer(t.pat, id, "stairs", "no");
    expect(t.mail.map((m) => m.to)).toEqual(["robin@example.com"]);
    expect(await t.pass(5)).toEqual([]);
  });
  it("hears that someone isn't coming anymore, and not what they said", async () => {
    const t = await pushed();
    await t.on(t.robin, "robin");
    await t.pat.ok("PUT", `${t.T}/leaving`, { leaving: "Family trouble" });
    expect(t.words(await t.pass())).toEqual([["Pat isn't coming anymore", "Open the trip to see what else it changes."]]);
  });
});

describe("when to leave", () => {
  it("is told the evening before and half an hour before, at night too", async () => {
    const t = await pushed(), at = (time: string) => t.at("2027-07-17", time, "America/Halifax");
    // What the server worked out, as every page has it. warnings.test.ts has how.
    await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: "Fly home", day: "2027-07-17", at: "06:20", from: "Halifax (YHZ)", to: "Boston (BOS)" });
    const v = await t.view(t.pat), leaves = [{ itemId: v.items[0].id, day: "2027-07-17", at: "03:00", to: "Halifax (YHZ)", from: "Blue house", stayId: null, minutes: 80, point: "x", who: [t.ids.pat], zone: "America/Halifax" }] as never;
    const said = () => noticesFor({ ...v, leaves }, t.clock.now, "America/Halifax").filter((n) => n.kind === "leave").map((n) => [n.title, ...n.lines, !!n.night]);
    t.at("2027-07-16", "16:59", "America/Halifax"); expect(said()).toEqual([]);
    t.at("2027-07-16", "17:00", "America/Halifax"); expect(said()).toEqual([["Leave tonight by 3:00 AM for your flight", "It's about 1 hour 20 minutes of driving.", false]]);
    at("02:29"); expect(said()).toEqual([]);
    at("02:30"); expect(said()).toEqual([["Leave by 3:00 AM for your flight", "It's about 1 hour 20 minutes of driving.", true]]);
    at("03:06"); expect(said()).toEqual([]);
  });
});

describe("the morning's email", () => {
  async function mailed() {
    const t = await pushed();
    for (const [who, id] of [["pat", t.ids.pat], ["lee", t.ids.lee]]) {
      t.db.prepare("INSERT INTO accounts (id, email, created_at, zone) VALUES (?, ?, '2027-01-01', ?)").run(who, `${who}@example.com`, HOME);
      t.db.prepare("UPDATE people SET account_id = ? WHERE id = ?").run(who, id);
    }
    // Said already, or it would be waiting for them too.
    for (const [b, id] of [[t.pat, t.ids.pat], [t.lee, t.ids.lee]] as const) await b.ok("PATCH", `${t.T}/people/${id}`, { wants: { around: "nature", neighbors: "far", stairs: "few", shower: "own", more: "" } });
    const mail = () => t.mail.splice(0);
    return { ...t, mails: mail };
  }
  it("goes at 8 to whoever has none on, once, with everything that needs them", async () => {
    const t = await mailed();
    await t.on(t.lee, "lee");
    await t.house({ title: "Dune cabin" });
    await t.job(t.ids.pat, "Ask about <parking>", "2027-03-09");
    await t.pass(5);
    expect(t.mails()).toEqual([]);
    t.at("2027-03-02", "07:59");
    await t.pass(5);
    const [m, ...rest] = t.mails();
    expect(rest).toEqual([]);
    expect([m.to, m.subject]).toEqual(["pat@example.com", "2 things need you (The coast)"]);
    expect(m.text).toBe(`Hi Pat, 2 things need you\n\nLook at Dune cabin\nSee if it's right for you.\n\nAsk about <parking>\nBy Tuesday, March 9\n\nOpen the trip:\n${HOST}/#/t/${t.id}\n\nStop these emails for this trip:\n${HOST}/#/t/${t.id}/email\n`);
    expect(m.html).toContain("Ask about &#60;parking&#62;");
    // Nothing is new the next day, and what comes up during the day waits.
    t.at("2027-03-03", "08:00"); await t.pass(3);
    expect(t.mails()).toEqual([]);
    await t.house({ title: "Red house" }); await t.pass(3);
    expect(t.mails()).toEqual([]);
    t.at("2027-03-04", "08:00"); await t.pass(3);
    expect(t.mails().map((x) => x.subject)).toEqual(["3 things need you (The coast)"]);
  });
  it("can be stopped by its person and nobody else, and is on to start with", async () => {
    const t = await mailed();
    expect((await t.view(t.pat)).daily).toBe(true);
    expect((await t.robin.call("PATCH", `${t.T}/people/${t.ids.pat}`, { daily: false })).status).toBe(403);
    expect((await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { daily: false })).daily).toBe(false);
    await t.house();
    t.at("2027-03-02", "08:00"); await t.pass();
    expect(t.mails().map((m) => m.to)).toEqual(["lee@example.com"]);
  });
  it("is one for all of someone's trips", async () => {
    const t = await mailed(), other = t.browser();
    const { id } = await other.ok("POST", "/trips", { title: "The lake", startsOn: "2027-08-01", endsOn: "2027-08-03", name: "Kim", others: ["Patricia"] });
    const lake = await t.robin.call("GET", `/trips/${id}`);
    expect(lake.status).toBe(401);
    const v = await other.ok("GET", `/trips/${id}`), her = v.people[1].id;
    t.db.prepare("UPDATE people SET account_id = 'pat' WHERE id = ?").run(her);
    await other.ok("POST", `/trips/${id}/jobs`, { title: "Bring the map", who: her });
    await t.job(t.ids.pat);
    t.at("2027-03-02", "08:00"); await t.pass();
    const [m, ...rest] = t.mails();
    expect(rest).toEqual([]);
    // What she wants in a place to stay at the lake as well, which she hasn't said.
    expect(m.subject).toBe("3 things need you");
    for (const s of ["The coast", "The lake", "Bring the map", "Ask about parking", `/#/t/${id}/email`, `/#/t/${t.id}/email`]) expect(m.text).toContain(s);
  });
  it("comes the next morning when it couldn't be sent, and doesn't start the day somebody adds their email", async () => {
    const t = await mailed();
    await t.house();
    t.at("2027-03-02", "07:59");
    let fail = true;
    const tell = teller(t.db, { send: async (m) => { if (fail) throw new Error("Down"); t.mail.push(m); }, url: HOST, now: () => t.clock.now });
    const error = console.error; console.error = () => {};
    for (let n = 0; n < 10; n++) { t.clock.now = new Date(t.clock.now.getTime() + 60_000); await tell(); }
    console.error = error;
    fail = false;
    await tell();
    expect(t.mails()).toEqual([]);
    t.at("2027-03-03", "08:00"); await tell();
    expect(t.mails().map((m) => m.to).sort()).toEqual(["lee@example.com", "pat@example.com"]);
    // Signed in at 8:30 with the page open.
    const s = setup([], undefined, {}), b = s.browser();
    s.clock.now = momentIn(HOME, "2027-03-05", "08:30");
    await b.ok("POST", "/trips", { title: "The lake", startsOn: "2027-08-01", endsOn: "2027-08-03", name: "Kim", others: [] });
    s.db.prepare("INSERT INTO accounts (id, email, created_at) VALUES ('k', 'kim@example.com', '2027-01-01')").run();
    s.db.prepare("INSERT INTO sessions (key_hash, account_id, created_at) SELECT key_hash, 'k', '2027-01-01' FROM devices").run();
    await b.raw("GET", "/trips", undefined, { "X-Zone": HOME });
    expect(s.db.prepare("SELECT zone, mail_day FROM accounts").get()).toEqual({ zone: HOME, mail_day: "2027-03-05" });
  });
});

describe("the services", () => {
  it("know this server by keys it makes once and keeps", () => {
    const db = openDb(":memory:"), keys = ownKeys(db);
    expect(ownKeys(db)).toEqual(keys);
    expect(Buffer.from(keys.publicKey, "base64url")).toHaveLength(65);
  });
  it("aren't asked to send to an address that isn't public", async () => {
    const sender = pushSender(ownKeys(openDb(":memory:")), HOST);
    expect(await sender.web({ endpoint: "https://192.168.1.4/x", p256dh: "p", auth: "a" }, { title: "", body: "", url: "", tag: "" }, { goodFor: 1, urgent: false })).toBe(false);
  });
  it("take one for the iPhone app over HTTP/2, signed with the key, and say when the app is gone", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" }), asked: { headers: IncomingHttpHeaders; body: string }[] = [];
    let answer: [number, object] = [200, {}];
    const server = createServer();
    server.on("stream", (stream, headers) => { let body = ""; stream.on("data", (d) => { body += d; }).on("end", () => { asked.push({ headers, body }); stream.respond({ ":status": answer[0] }); stream.end(JSON.stringify(answer[1])); }); });
    await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
    const real = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const apple = new Apple(privateKey.export({ type: "pkcs8", format: "pem" }) as string, "KEY1234567", { real, test: real }), token = "ab".repeat(32);
    const one = { title: "Leave by 11:00 AM for your flight", body: "It's about 1 hour of driving.", url: `${HOST}/#/t/x/item/y`, tag: "x leave y" };
    expect(await apple.notify({ token, test: false }, one, { goodFor: 60, urgent: true })).toEqual({ token, test: false });
    const [{ headers, body }] = asked;
    expect(headers).toMatchObject({ ":path": `/3/device/${token}`, "apns-topic": JSON.parse(readFileSync("phone/app.json", "utf8")).expo.ios.bundleIdentifier, "apns-push-type": "alert", "apns-priority": "10" });
    expect(JSON.parse(body)).toEqual({ aps: { alert: { title: one.title, body: one.body }, sound: "default" }, body: { url: one.url } });
    const [head, claims, signature] = headers.authorization!.replace(/^bearer /i, "").split(".");
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
    answer = [410, { reason: "Unregistered" }];
    expect(await apple.notify({ token, test: false }, one, { goodFor: 60, urgent: false })).toBeNull();
    server.close();
  });
});
