import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { type Email, type Inbox, MAX_FILE, type Read } from "../src/inbox.ts";
import type { Mail } from "../src/mail.ts";
import { inOrder, linkAlone, sharedName } from "../../shared/sharing.ts";
import type { TripView } from "../../shared/types.ts";

const HOST = "https://trips.example.com";
const FLIGHT: Read = { plan: [{ kind: "flight", title: "Fly to Gull Cove", day: "2027-07-10", starts: "16:20", ends: null, where: null, note: null, link: null, confirmation: "AB12CD", people: [] }], places: [] };
const PDF = Buffer.from("%PDF-1.4\nA booking"), PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489", "hex");

async function setup(withInbox = true) {
  const db = openDb(":memory:"), now = new Date(2027, 2, 1, 12), mail: Mail[] = [], read: Email[] = [];
  const inbox: Inbox = { domain: "in.example.com", secret: "whsec_dGVzdA==", fetch: async () => { throw new Error("Not by email"); }, read: async (e) => { read.push(e); return FLIGHT; } };
  const app = createApp(db, { starters: [], url: HOST, send: async (m) => mail.push(m), secureCookies: true, now: () => now, ...(withInbox && { inbox }) });
  const browser = () => {
    let cookie = "";
    return async (method: string, path: string, body?: unknown) => {
      const res = await app.request(`${HOST}/api${path}`, { method, headers: { Host: "trips.example.com", Origin: HOST, Cookie: cookie, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      cookie = res.headers.get("Set-Cookie")?.split(";")[0] ?? cookie;
      return { status: res.status, json: (await res.json()) as any };
    };
  };
  const robin = browser(), pat = browser(), lee = browser();
  const start = async (title: string, startsOn?: string, endsOn?: string): Promise<string> => (await robin("POST", "/trips", { title, startsOn, endsOn, name: "Robin", others: ["Pat", "Lee"] })).json.id;
  const id = await start("The coast", "2027-07-10", "2027-07-17"), T = `/trips/${id}`;
  const view = async (b: typeof robin): Promise<TripView> => (await b("GET", T)).json;
  const people = (await view(robin)).people;
  await pat("POST", "/enter", { token: people[1].token });
  await lee("POST", "/enter", { token: people[2].token });
  const keyOf = async (b: typeof robin): Promise<string> => (await b("PUT", "/share-key")).json.key;
  // The card on the phone has the key and no cookie.
  const card = async (method: string, path: string, key: string, body?: FormData) => {
    const res = await app.request(`${HOST}/api${path}`, { method, headers: { Host: "trips.example.com", Authorization: `Bearer ${key}` }, body });
    return { status: res.status, json: (await res.json()) as any };
  };
  const share = async (key: string, o: { text?: string; id?: string; files?: [string, Buffer][]; trip?: string }) => {
    const form = new FormData();
    if (o.id) form.set("id", o.id);
    if (o.text) form.set("text", o.text);
    for (const [name, bytes] of o.files ?? []) form.append("file", new File([new Uint8Array(bytes)], name));
    const r = await card("POST", `/shared/trips/${o.trip ?? id}`, key, form);
    await new Promise((done) => setTimeout(done, 0));
    return r;
  };
  return { app, mail, read, robin, pat, lee, browser, start, id, T, view, people, keyOf, card, share };
}

describe("sharing from another app", () => {
  it("takes in a PDF, reads it, and leaves it for a planner to add", async () => {
    const s = await setup(), key = await s.keyOf(s.pat);
    expect((await s.share(key, { files: [["Booking.pdf", PDF]] })).json).toEqual({ sent: true });
    const [sent] = (await s.view(s.robin)).sent!;
    expect(sent).toMatchObject({ personId: s.people[1].id, subject: "Booking.pdf", shared: true, reading: false, files: [{ name: "Booking.pdf", type: "application/pdf" }], drafts: [{ title: "Fly to Gull Cove" }] });
    expect((await s.view(s.robin)).items).toEqual([]);
    expect(s.mail).toEqual([]);
  });

  it("is seen by whoever shared it and the planners, and nobody else", async () => {
    const s = await setup();
    await s.share(await s.keyOf(s.pat), { text: "Dinner at 7" });
    expect((await s.view(s.pat)).sent).toHaveLength(1);
    expect((await s.view(s.robin)).sent).toHaveLength(1);
    expect(JSON.stringify(await s.view(s.lee))).not.toContain("Dinner at 7");
  });

  it("has a key that's the same each time, and can't read a trip or be used as the app", async () => {
    const s = await setup(), key = await s.keyOf(s.pat);
    expect(await s.keyOf(s.pat)).toBe(key);
    expect(await s.keyOf(s.lee)).not.toBe(key);
    for (const path of [s.T, `${s.T}/inbox`, "/connected/trips", `/connected${s.T}`]) expect((await s.card("GET", path, key)).status, path).toBe(path.includes("connected/trips/") ? 404 : 401);
    const cookie = await s.app.request(`${HOST}/api${s.T}`, { headers: { Cookie: `trip_key=${key}` } });
    expect(cookie.status).toBe(401);
  });

  it("only lists and takes things for the trips they're on, and no more than the card needs", async () => {
    const s = await setup(), other = await s.start("Only Robin opened this", "2027-04-01", "2027-04-05"), key = await s.keyOf(s.pat);
    expect((await s.card("GET", "/shared/trips?today=2027-03-01", key)).json).toEqual({ trips: [{ id: s.id, title: "The coast", when: "July 10 to 17" }], most: { files: 3, bytes: MAX_FILE, size: "4.2 MB" } });
    expect((await s.share(key, { trip: other, text: "Hello" })).status).toBe(401);
    expect((await s.card("GET", "/shared/trips?today=2027-03-01", await s.keyOf(s.robin))).json.trips.map((t: { title: string }) => t.title)).toEqual(["Only Robin opened this", "The coast"]);
  });

  it("stops when they sign out, get a new link or aren't coming anymore", async () => {
    const s = await setup(), pat = await s.keyOf(s.pat), lee = await s.keyOf(s.lee);
    await s.pat("POST", "/sign-out", {});
    expect((await s.share(pat, { text: "Hello" })).status).toBe(401);
    expect(await s.keyOf(s.pat)).toBe(null);
    expect((await s.card("GET", "/shared/trips", "made-up")).json.error).toBe("Open Wanderment and go to your trip. Then come back and share this again.");
    expect((await s.robin("POST", `${s.T}/people/${s.people[2].id}/link`, {})).status).toBe(200);
    expect((await s.share(lee, { text: "Hello" })).status).toBe(401);
    expect((await s.view(s.robin)).sent ?? []).toEqual([]);
  });

  it("understands the form as the card writes it, with a name in another alphabet", async () => {
    // phone/targets/share/ShareServer.swift.
    const s = await setup(), key = await s.keyOf(s.pat), edge = "wanderment-1";
    const part = (head: string, bytes: Buffer) => Buffer.concat([Buffer.from(`--${edge}\r\nContent-Disposition: form-data; ${head}\r\n\r\n`), bytes, Buffer.from("\r\n")]);
    const body = Buffer.concat([part('name="id"', Buffer.from("A1B2C3D4-0000")), part('name="text"', Buffer.from("Our hotel")), part('name="file"; filename="Réservation 京都.pdf"\r\nContent-Type: application/pdf', PDF), Buffer.from(`--${edge}--\r\n`)]);
    const res = await s.app.request(`${HOST}/api/shared/trips/${s.id}`, { method: "POST", headers: { Host: "trips.example.com", Authorization: `Bearer ${key}`, "Content-Type": `multipart/form-data; boundary=${edge}` }, body: new Uint8Array(body) });
    expect(res.status).toBe(200);
    await new Promise((done) => setTimeout(done, 0));
    const [sent] = (await s.view(s.pat)).sent!;
    expect(sent).toMatchObject({ text: "Our hotel", files: [{ name: "Réservation 京都.pdf", type: "application/pdf" }] });
    expect(s.read[0].files[0].bytes).toEqual(PDF);
  });

  it("isn't added twice when it's sent again", async () => {
    const s = await setup(), key = await s.keyOf(s.pat);
    for (let n = 0; n < 2; n++) expect((await s.share(key, { id: "A1B2C3D4-0000", text: "Dinner at 7" })).status).toBe(200);
    expect((await s.view(s.robin)).sent).toHaveLength(1);
    expect(s.read).toHaveLength(1);
  });

  it("says what it can't take, and keeps none of it", async () => {
    const s = await setup(), key = await s.keyOf(s.pat), says = async (o: Parameters<typeof s.share>[1]) => { const r = await s.share(key, o); return [r.status, r.json.error]; };
    expect(await says({})).toEqual([400, "There was nothing in that to send. Try a screenshot or a PDF."]);
    expect(await says({ files: [["Trip.docx", Buffer.from("PK")], ["Booking.pdf", PDF]] })).toEqual([400, "Trip.docx can't be sent. It has to be a picture or a PDF."]);
    expect(await says({ files: [["Big.pdf", Buffer.concat([PDF, Buffer.alloc(MAX_FILE)])]] })).toEqual([413, "Big.pdf is too big. The most is 4.2 MB."]);
    expect(await says({ files: [1, 2, 3, 4].map((n) => [`${n}.png`, PNG]) })).toEqual([400, "Share up to 3 at a time."]);
    expect((await s.view(s.robin)).sent ?? []).toEqual([]);
  });

  it("doesn't spend a reading on a link by itself, which can't be opened", async () => {
    const s = await setup(), key = await s.keyOf(s.pat);
    await s.share(key, { text: "https://www.gullcoveinn.example/rooms/4" });
    expect(s.read).toEqual([]);
    expect((await s.view(s.robin)).sent).toMatchObject([{ subject: "gullcoveinn.example", drafts: [], reading: false }]);
  });

  it("isn't offered where nothing can be sent in", async () => {
    const s = await setup(false);
    expect(await s.keyOf(s.pat)).toBe(null);
  });
});

describe("what the card says", () => {
  it("starts with the trip that's next, and leaves the ones that are over for last", () => {
    const t = (title: string, startsOn: string | null = null, endsOn = startsOn) => ({ id: title, title, startsOn, endsOn });
    const trips = [t("over", "2027-01-02"), t("no dates"), t("later", "2027-08-01"), t("just over", "2027-02-28"), t("on now", "2027-02-27", "2027-03-01")];
    expect(inOrder(trips, "2027-03-01").map((x) => x.title)).toEqual(["on now", "later", "no dates", "just over", "over"]);
  });
  it("names what was shared", () => {
    const pic = { name: "IMG_0412.PNG", type: "image/png" };
    expect(sharedName("", [pic])).toBe("A picture");
    expect(sharedName("", [pic, pic])).toBe("2 pictures");
    expect(sharedName("", [pic, { name: "Booking.pdf", type: "application/pdf" }])).toBe("Booking.pdf");
    expect(sharedName("Dinner at 7\nBring cash", [])).toBe("Dinner at 7");
    expect(linkAlone({ text: "See https://a.example", files: [] })).toBeUndefined();
  });
});
