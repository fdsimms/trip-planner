import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { openDb } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { ALL_READS_A_DAY, draftsFrom, type Email, type Inbox, type Read, READS_A_DAY } from "../src/inbox.ts";
import { resendInbox, signed } from "../src/resendInbox.ts";
import { subjectLine } from "../../shared/sent.ts";
import type { Mail } from "../src/mail.ts";
import type { TripView } from "../../shared/types.ts";

const HOST = "https://trips.example.com", KEY = Buffer.from("a secret for tests"), SECRET = `whsec_${KEY.toString("base64")}`;
const FLIGHT: Read = { plan: [{ kind: "flight", title: "Fly to Gull Cove, AC 123", day: "2027-07-10", starts: "16:20", ends: null, where: null, note: null, link: null, confirmation: "AB12CD", people: ["pat", "Nobody"] }], places: [] };
const sign = (body: string, at: Date) => {
  const id = "msg_1", timestamp = String(Math.floor(at.getTime() / 1000));
  return { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${createHmac("sha256", KEY).update(`${id}.${timestamp}.${body}`).digest("base64")}` };
};

async function setup(read: Inbox["read"] = async () => FLIGHT) {
  const db = openDb(":memory:");
  const now = new Date(2027, 2, 1, 12);
  const mail: Mail[] = [];
  const emails: Record<string, Email> = {};
  const app = createApp(db, { starters: [], url: HOST, send: async (m) => mail.push(m), secureCookies: true, now: () => now, inbox: { domain: "in.example.com", secret: SECRET, fetch: async (id) => emails[id], read } });
  const browser = () => {
    let cookie = "";
    const raw = async (method: string, path: string, body?: unknown) => {
      const res = await app.request(`${HOST}/api${path}`, { method, headers: { Host: "trips.example.com", Origin: HOST, Cookie: cookie, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      cookie = res.headers.get("Set-Cookie")?.split(";")[0] ?? cookie;
      return res;
    };
    const call = async (method: string, path: string, body?: unknown) => { const r = await raw(method, path, body); return { status: r.status, json: (await r.json()) as any }; };
    return { raw, call };
  };
  const robin = browser(), pat = browser(), lee = browser();
  const { id } = (await robin.call("POST", "/trips", { title: "The coast", startsOn: "2027-07-10", endsOn: "2027-07-17", name: "Robin", others: ["Pat", "Lee"] })).json;
  const T = `/trips/${id}`;
  const view = async (b: typeof robin): Promise<TripView> => (await b.call("GET", T)).json;
  const people = (await view(robin)).people;
  await pat.call("POST", "/enter", { token: people[1].token });
  await lee.call("POST", "/enter", { token: people[2].token });
  const address: string = (await pat.call("GET", `${T}/inbox`)).json.address;
  const hook = (body: string, headers: Record<string, string>) => app.request(`${HOST}/inbound/resend`, { method: "POST", headers, body });
  const deliver = async (emailId: string, over: Partial<Email> = {}) => {
    emails[emailId] = { id: emailId, to: [address], from: "Pat <pat@example.com>", subject: "Fwd: Your flight", text: "AC 123, July 10, 4:20 PM", forwardedByRule: false, files: [], ...over };
    const body = JSON.stringify({ type: "email.received", data: { email_id: emailId } });
    const res = await hook(body, sign(body, now));
    await new Promise((r) => setTimeout(r, 0));
    return res.status;
  };
  return { db, app, mail, now, robin, pat, lee, T, view, people, address, deliver, hook };
}

describe("sending things in", () => {
  it("gives each person an address of their own, and keeps it", async () => {
    const s = await setup();
    expect(s.address).toMatch(/^the-coast-pat-[a-z2-9]{8}@in\.example\.com$/);
    expect((await s.pat.call("GET", `${s.T}/inbox`)).json.address).toBe(s.address);
    expect((await s.lee.call("GET", `${s.T}/inbox`)).json.address).not.toBe(s.address);
    expect((await (await s.pat.raw("GET", `${s.T}/inbox.vcf`)).text())).toContain(s.address);
    expect((await (await s.pat.raw("GET", `${s.T}/inbox.vcf`)).text())).toContain("N:;Wanderment: The coast;;;\r\nFN:Wanderment: The coast\r\n");
  });

  it("cuts a long trip name between words, and leaves out what can't go in an address", async () => {
    const s = await setup();
    const made = async (title: string) => {
      s.db.prepare("UPDATE trips SET title = ?").run(title);
      s.db.prepare("UPDATE people SET inbox = NULL").run();
      return (await s.pat.call("GET", `${s.T}/inbox`)).json.address.split("@")[0].slice(0, -"-12345678".length);
    };
    expect(await made("Zoë's 40th: Montréal & Québec City, together")).toBe("zoes-40th-montreal-quebec-city-pat");
    expect(await made("京都")).toBe("pat");
  });

  it("still takes what's sent to an address from before, until a new link", async () => {
    const s = await setup();
    s.db.prepare("UPDATE people SET inbox_was = 'pat-old', inbox = NULL WHERE id = ?").run(s.people[1].id);
    await s.deliver("e1", { to: ["pat-old@in.example.com"] });
    expect((await s.view(s.pat)).sent).toHaveLength(1);
    await s.robin.call("POST", `${s.T}/people/${s.people[1].id}/link`, {});
    await s.deliver("e2", { to: ["pat-old@in.example.com"] });
    expect((await s.view(s.robin)).sent).toHaveLength(1);
  });

  it("holds what's read for a planner, and shows it to nobody else but its sender", async () => {
    const s = await setup();
    expect(await s.deliver("e1")).toBe(200);
    const planner = await s.view(s.robin);
    expect(planner.items).toEqual([]);
    expect(planner.sent).toHaveLength(1);
    expect(planner.sent![0].drafts[0]).toMatchObject({ what: "plan", title: "Fly to Gull Cove, AC 123", day: "2027-07-10", at: "16:20", until: null, people: [s.people[1].id] });
    expect((await s.view(s.pat)).sent).toHaveLength(1);
    expect((await s.view(s.lee)).sent).toEqual([]);
    expect(s.mail).toHaveLength(1);
    expect(s.mail[0].to).toBe("pat@example.com");
    expect(s.mail[0].text).toContain("Robin will check it");
  });

  it("is added once, by a planner, with who's on it", async () => {
    const s = await setup();
    await s.deliver("e1");
    const [sent] = (await s.view(s.robin)).sent!;
    const item = { kind: "flight", title: "Fly to Gull Cove, AC 123", day: "2027-07-10", at: "16:20", sent: { id: sent.id, draft: sent.drafts[0].id }, who: [s.people[1].id] };
    expect((await s.pat.call("POST", `${s.T}/items`, item)).status).toBe(403);
    const added = await s.robin.call("POST", `${s.T}/items`, item);
    expect(added.status).toBe(200);
    expect(added.json.items[0].in).toEqual([s.people[1].id]);
    expect(added.json.sent).toEqual([]);
    expect((await s.robin.call("POST", `${s.T}/items`, item)).status).toBe(409);
    expect((await s.view(s.robin)).items).toHaveLength(1);
  });

  it("keeps the files that are picked with what was added, for whoever it's for, and deletes the rest", async () => {
    const s = await setup(), bytes = new TextEncoder().encode("%PDF-1.7 made up");
    await s.deliver("e1", { files: [{ name: "boarding_pass-pat.pdf", type: "application/pdf", bytes }, { name: "logo.png", type: "image/png", bytes }, { name: "photo.heic", type: "image/heic", bytes }] });
    const [sent] = (await s.view(s.robin)).sent!, [pass, , photo] = sent.files;
    const add = (who: string[], keep: string[]) => s.robin.call("POST", `${s.T}/items`, { kind: "flight", title: "Fly to Gull Cove", day: "2027-07-10", sent: { id: sent.id, draft: sent.drafts[0].id, keep }, who });
    const { items, tickets } = (await add([s.people[1].id], [pass.id, photo.id, "somebody else's"])).json as TripView;
    expect(tickets).toEqual([expect.objectContaining({ title: "boarding pass pat", name: "boarding_pass-pat.pdf", type: "application/pdf", personId: s.people[1].id, itemId: items[0].id })]);
    const file = await s.pat.raw("GET", `${s.T}/tickets/${tickets![0].id}`);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
    expect((await s.view(s.lee)).tickets).toEqual([]);
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM sent_files").get()).toEqual({ n: 0 });
    // The email is dealt with, so nothing more comes out of it.
    expect((await add([], [pass.id])).status).toBe(409);
    expect((await s.view(s.robin)).tickets).toHaveLength(1);
  });

  it("stays waiting when it can't be saved", async () => {
    const s = await setup();
    await s.deliver("e1");
    const [sent] = (await s.view(s.robin)).sent!;
    expect((await s.robin.call("POST", `${s.T}/items`, { title: "Too late", day: "2027-08-01", sent: { id: sent.id, draft: sent.drafts[0].id } })).status).toBe(400);
    expect((await s.view(s.robin)).sent![0].drafts).toHaveLength(1);
  });

  it("takes the same email once, even after it's been dealt with", async () => {
    const s = await setup();
    await s.deliver("e1");
    const [sent] = (await s.view(s.robin)).sent!;
    expect((await s.lee.call("DELETE", `${s.T}/sent/${sent.id}`)).status).toBe(409);
    expect((await s.pat.call("DELETE", `${s.T}/sent/${sent.id}`)).status).toBe(200);
    await s.deliver("e1");
    expect((await s.view(s.robin)).sent).toEqual([]);
    expect(s.mail).toHaveLength(1);
  });

  it("keeps what can't be read, with its files", async () => {
    const s = await setup(async () => { throw new Error("no"); });
    await s.deliver("e1", { files: [{ name: "shot.png", type: "image/png", bytes: new Uint8Array([1, 2]) }, { name: "run.html", type: "text/html", bytes: new Uint8Array([3]) }] });
    const [sent] = (await s.view(s.robin)).sent!;
    expect(sent).toMatchObject({ drafts: [], reading: false, text: "AC 123, July 10, 4:20 PM" });
    expect(sent.files.map((f) => f.name)).toEqual(["shot.png"]);
    expect((await s.pat.raw("GET", `${s.T}/sent-files/${sent.files[0].id}`)).status).toBe(200);
    expect((await s.lee.raw("GET", `${s.T}/sent-files/${sent.files[0].id}`)).status).toBe(404);
    expect(s.mail[0].subject).toBe("We got it, but couldn't read it");
  });

  it("never writes back to the airline when a mail rule forwarded it", async () => {
    const s = await setup();
    await s.deliver("e1", { from: "bookings@air.example.com", forwardedByRule: true });
    await s.deliver("e2", { from: "no-reply@air.example.com" });
    expect(s.mail).toEqual([]);
    expect((await s.view(s.robin)).sent).toHaveLength(2);
  });

  it("stops reading past the day's limit, and still keeps them", async () => {
    let reads = 0;
    const s = await setup(async () => { reads++; return FLIGHT; });
    for (let i = 0; i <= READS_A_DAY; i++) await s.deliver(`e${i}`);
    expect(reads).toBe(READS_A_DAY);
    expect((await s.view(s.robin)).sent).toHaveLength(READS_A_DAY + 1);
  });

  it("stops reading past the whole app's limit, whoever it's from", async () => {
    let reads = 0;
    const s = await setup(async () => { reads++; return FLIGHT; });
    const lees: string = (await s.lee.call("GET", `${s.T}/inbox`)).json.address;
    for (let i = 0; i < READS_A_DAY + 5; i++) await s.deliver(`p${i}`);
    for (let i = 0; i < READS_A_DAY; i++) await s.deliver(`l${i}`, { to: [lees] });
    // What Pat sent past their own limit wasn't read, so it doesn't count against everyone's.
    expect(reads).toBe(ALL_READS_A_DAY);
    expect((await s.view(s.robin)).sent).toHaveLength(READS_A_DAY * 2 + 5);
  });

  it("ignores an address nobody has, and a new link ends the old address", async () => {
    const s = await setup();
    await s.deliver("e1", { to: ["pat-nothing@in.example.com"] });
    await s.deliver("e2", { to: [s.address.replace("in.example.com", "other.example.com")] });
    await s.robin.call("POST", `${s.T}/people/${s.people[1].id}/link`, {});
    await s.deliver("e3");
    expect((await s.view(s.robin)).sent).toEqual([]);
  });

  it("refuses a webhook that isn't signed", async () => {
    const s = await setup();
    const body = JSON.stringify({ type: "email.received", data: { email_id: "e1" } });
    expect((await s.hook(body, {})).status).toBe(401);
    expect((await s.hook(`${body} `, sign(body, s.now))).status).toBe(401);
    expect((await s.hook(body, sign(body, new Date(s.now.getTime() - 600_000)))).status).toBe(401);
    expect(signed(SECRET, { id: "msg_1", timestamp: "nonsense", signature: "v1,aaaa" }, body, s.now)).toBe(false);
  });
});

describe("what's read", () => {
  it("is held to what the trip can take", () => {
    const [stay, plan] = draftsFrom({
      plan: [{ ...FLIGHT.plan[0], kind: "rocket", day: "next week", starts: "4pm", ends: "17:00", link: "javascript:alert(1)" }, { ...FLIGHT.plan[0], title: " " }],
      places: [{ title: "Red cottage", town: null, address: null, link: "https://example.com/1", bookedOn: null, firstNight: "2027-07-10", leaveDay: "2027-07-10", total: -5, currency: "XYZ", confirmation: null, lastFreeCancel: null, arrival: null, doorCode: null, isBooked: true }],
    }, []);
    expect(plan).toMatchObject({ kind: "other", day: null, at: null, until: null, url: "" });
    expect(stay).toMatchObject({ what: "stay", checkIn: "2027-07-10", checkOut: null, totalCents: null, currency: null, phone: "" });
    const numbers = draftsFrom({ plan: [{ ...FLIGHT.plan[0], phone: "+1 902-555-0118" }, { ...FLIGHT.plan[0], phone: "call Sal" }], places: [] }, []);
    expect(numbers.map((d) => d.phone)).toEqual(["+1 902-555-0118", ""]);
  });
});

describe("asking Resend for an email", () => {
  it("puts together who it was for, its words and its files", async () => {
    const asked: [string, string | undefined][] = [];
    const get = (async (url: string, o: { headers: Record<string, string> }) => {
      asked.push([url, o.headers.Authorization]);
      if (url.endsWith("/attachments")) return Response.json({ data: [{ filename: "a.pdf", content_type: "application/pdf", size: 3, download_url: "https://files.example.com/a" }] });
      if (url.startsWith("https://files.")) return new Response("abc");
      return Response.json({ id: "e1", to: ["pat@example.com"], received_for: ["pat-1@in.example.com"], from: "a@b.example", subject: "Hi", text: null, html: "<style>p{}</style><p>Gate 4</p><p>4 &amp; 5</p>", headers: { "X-Forwarded-To": "x" }, attachments: [{}] });
    }) as unknown as typeof fetch;
    const e = await resendInbox("re_1", get)("e1");
    expect(e).toMatchObject({ to: ["pat-1@in.example.com", "pat@example.com"], text: "Gate 4\n4 & 5", forwardedByRule: true, files: [{ name: "a.pdf", type: "application/pdf" }] });
    expect(asked.find(([u]) => u.startsWith("https://files."))![1]).toBeUndefined();
  });
});

describe("flights and currencies read from an email", () => {
  it("keeps a flight's details, and a price in baht", () => {
    const [stay, plan] = draftsFrom({
      plan: [{ ...FLIGHT.plan[0], from: "Halifax", to: "Gull Cove", airline: "Air Canada", flightNumber: "AC 123", landsDaysLater: 1 }],
      places: [{ title: "Raft house", town: null, address: null, link: null, bookedOn: null, firstNight: null, leaveDay: null, total: 3000, currency: "THB", confirmation: null, lastFreeCancel: null, arrival: null, doorCode: null, isBooked: true }],
    }, []);
    expect(plan).toMatchObject({ from: "Halifax", to: "Gull Cove", airline: "Air Canada", flightNumber: "AC 123", daysLater: 1 });
    expect(stay).toMatchObject({ currency: "THB" });
  });
  it("keeps what kind of place it is, when the email says", () => {
    const place = { title: "Hotel Ribeira", town: null, address: null, link: null, bookedOn: null, firstNight: null, leaveDay: null, total: null, currency: null, confirmation: null, lastFreeCancel: null, arrival: null, doorCode: null, isBooked: true };
    const kinds = draftsFrom({ plan: [], places: [{ ...place, kind: "hotel" }, { ...place, kind: "castle" }, place] as Read["places"] }, []).map((d) => (d.what === "stay" ? (d.kind ?? null) : ""));
    expect(kinds).toEqual(["hotel", null, null]);
  });
  it("has no flight details on anything else", () => {
    const [plan] = draftsFrom({ plan: [{ ...FLIGHT.plan[0], kind: "eat", from: "Halifax" }], places: [] }, []);
    expect(plan).not.toHaveProperty("from");
  });
});

it("takes what forwarding adds off the front of a subject", () => {
  expect(subjectLine("Fwd: Subject: Your flight is booked")).toBe("Your flight is booked");
  expect(subjectLine("RE: FW: Your flight is booked")).toBe("Your flight is booked");
  expect(subjectLine("Regarding your booking: Gull Cove")).toBe("Regarding your booking: Gull Cove");
  expect(subjectLine("Fwd: ")).toBe("No subject");
});
