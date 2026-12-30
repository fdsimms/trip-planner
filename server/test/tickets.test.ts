import { describe, expect, it } from "vitest";
import { type Browser, PNG, trip } from "./helpers.ts";
import { byLine, groupLines, wordsOf } from "../../shared/changeWords.ts";
import type { AllChanges } from "../../shared/changes.ts";
import { carriedOn, isCarried, MAX_TICKET, sizeText, ticketsOn } from "../../shared/tickets.ts";
import type { Ticket, TripView } from "../../shared/types.ts";

const PDF = new TextEncoder().encode("%PDF-1.7\nA made-up ticket");
export const form = (b: Record<string, string>, bytes: Uint8Array = PDF, name = "seat 12a.pdf") => {
  const f = new FormData();
  for (const [k, v] of Object.entries(b)) f.append(k, v);
  f.append("file", new File([bytes as unknown as BlobPart], name));
  return f;
};

async function withTrain() {
  const t = await trip();
  const v: TripView = await t.robin.ok("POST", `${t.T}/items`, { kind: "train", title: "Train to Gull Cove", day: "2027-07-11", at: "09:30" });
  const train = v.items[0].id;
  const add = (b: Browser, body: Record<string, string> = {}, bytes?: Uint8Array): Promise<TripView> => b.ok("POST", `${t.T}/tickets`, form({ item: train, ...body }, bytes));
  const titles = async (b: Browser) => (await t.view(b)).tickets!.map((x) => x.title);
  const status = async (b: Browser, id: string) => (await b.raw("GET", `${t.T}/tickets/${id}`)).status;
  return { ...t, train, add, titles, status };
}

describe("tickets and PDFs", () => {
  it("gives one person's ticket to them, whoever added it and the planners, and the rest to everyone", async () => {
    const t = await withTrain();
    await t.add(t.lee, { person: t.ids.pat, title: "Pat's seat" });
    await t.add(t.robin, { title: "Booking" });
    await t.add(t.pat, { person: t.ids.pat });
    expect(await t.titles(t.robin)).toEqual(["Pat's seat", "Booking", "Pat's ticket"]);
    expect(await t.titles(t.pat)).toEqual(["Pat's seat", "Booking", "Pat's ticket"]);
    expect(await t.titles(t.lee)).toEqual(["Pat's seat", "Booking"]);
    const [seat, booking, own] = (await t.view(t.robin)).tickets!.map((x) => x.id);
    for (const [b, id, is] of [[t.pat, seat, 200], [t.lee, seat, 200], [t.lee, own, 404], [t.robin, own, 200], [t.lee, booking, 200], [t.browser(), booking, 401]] as const) expect(await t.status(b, id)).toBe(is);
    // Whose it is can be changed, and then whoever it isn't for can't open it.
    await t.robin.ok("PATCH", `${t.T}/tickets/${booking}`, { person: t.ids.pat });
    expect(await t.status(t.lee, booking)).toBe(404);
    expect(JSON.stringify(await t.view(t.lee))).not.toContain("Booking");
  });

  it("sends the file as what it is, and never as a page", async () => {
    const t = await withTrain();
    const [pdf] = (await t.add(t.robin)).tickets!, picture = (await t.add(t.robin, { title: "Code" }, PNG)).tickets![1];
    const got = await t.pat.raw("GET", `${t.T}/tickets/${pdf.id}`);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PDF);
    expect(Object.fromEntries(got.headers)).toMatchObject({ "content-type": "application/pdf", "content-disposition": "inline; filename*=UTF-8''seat%2012a.pdf", "x-content-type-options": "nosniff", "cache-control": "private, max-age=31536000, immutable" });
    expect(picture).toMatchObject({ type: "image/png", title: "Code", personId: null, itemId: t.train, stayId: null, size: PNG.length });
  });

  it("refuses what isn't a PDF or a picture, whatever it's called, and one that's too big", async () => {
    const t = await withTrain();
    const send = async (bytes: Uint8Array) => { const r = await t.pat.call("POST", `${t.T}/tickets`, form({ item: t.train }, bytes)); return [r.status, r.json.error]; };
    expect(await send(new TextEncoder().encode("<script>alert(1)</script>"))).toEqual([400, expect.stringContaining("isn't a PDF or a picture")]);
    expect(await send(new Uint8Array())).toEqual([400, expect.stringContaining("Pick a PDF")]);
    const big = new Uint8Array(MAX_TICKET + 1);
    big.set(PDF);
    expect(await send(big)).toEqual([413, "That file is too big. The most is 5 MB."]);
    expect(await send(big.slice(0, MAX_TICKET))).toEqual([200, undefined]);
    expect((await t.pat.call("POST", `${t.T}/tickets`, form({ item: "nothing" }))).status).toBe(404);
    expect((await t.pat.call("POST", `${t.T}/tickets`, form({ item: t.train, person: "nobody" }))).status).toBe(404);
  });

  it("lets only a planner or whoever added it change one or take it off", async () => {
    const t = await withTrain();
    const [mine] = (await t.add(t.lee, { title: "Bikes" })).tickets!;
    expect((await t.pat.call("PATCH", `${t.T}/tickets/${mine.id}`, { title: "Mine" })).status).toBe(403);
    expect((await t.pat.call("DELETE", `${t.T}/tickets/${mine.id}`)).status).toBe(403);
    await t.lee.ok("PATCH", `${t.T}/tickets/${mine.id}`, { title: "Two bikes" });
    expect(await t.titles(t.pat)).toEqual(["Two bikes"]);
    await t.robin.ok("DELETE", `${t.T}/tickets/${mine.id}`);
    expect(await t.titles(t.lee)).toEqual([]);
  });

  it("goes with what it's on, and hides with a place only planners see", async () => {
    const t = await withTrain();
    await t.add(t.robin);
    const secret = await t.house({ shown: false });
    const [, pass] = (await t.robin.ok("POST", `${t.T}/tickets`, form({ stay: secret, title: "Parking pass" }))).tickets;
    expect(await t.titles(t.pat)).toEqual(["Ticket"]);
    expect(await t.status(t.pat, pass.id)).toBe(404);
    expect((await t.pat.call("POST", `${t.T}/tickets`, form({ stay: secret }))).status).toBe(404);
    expect((await t.pat.ok("GET", `${t.T}/changes`) as AllChanges).changes.filter((c) => c.what === "ticket")).toHaveLength(1);
    await t.robin.ok("PATCH", `${t.T}/stays/${secret}`, { shown: true });
    expect(await t.status(t.pat, pass.id)).toBe(200);
    await t.robin.ok("DELETE", `${t.T}/items/${t.train}`);
    expect(await t.titles(t.robin)).toEqual(["Parking pass"]);
    // What went along with the train isn't a change of its own.
    expect((await t.robin.ok("GET", `${t.T}/changes`) as AllChanges).changes.filter((c) => c.what === "ticket" && !c.after)).toEqual([]);
  });

  it("tells whoever it's for, and nobody who can't open it", async () => {
    const t = await withTrain();
    for (const b of [t.pat, t.lee]) await b.ok("PUT", `${t.T}/news/seen`, { thing: "all", upTo: t.clock.now.toISOString() });
    const says = async (b: Browser) => { const v = await t.view(b); return v.changes!.filter((c) => c.what === "ticket").map((c) => { const w = wordsOf(c, v, "2027-03-01")!; return [w.title, ...w.lines, byLine(c, w.did, v)]; }); };
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    const [seat] = (await t.add(t.robin, { person: t.ids.pat, title: "Seat 12A" })).tickets!;
    expect(await says(t.pat)).toEqual([["Your ticket for Train to Gull Cove is here", "Seat 12A", "Robin added it"]]);
    expect(await says(t.lee)).toEqual([]);
    expect(JSON.stringify(await t.lee.ok("GET", `${t.T}/changes`))).not.toContain("Seat 12A");
    const everything = await t.robin.ok("GET", `${t.T}/changes`) as AllChanges;
    expect(groupLines(await t.view(t.robin), everything.changes, everything.told, "2027-03-01").join(" ")).not.toContain("Seat 12A");
    // Now it's for everyone, so it's new to Lee, who's told only that.
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.robin.ok("PATCH", `${t.T}/tickets/${seat.id}`, { person: null });
    expect(await says(t.lee)).toEqual([["New on Train to Gull Cove: Seat 12A", "For everyone", "Robin added it"]]);
  });

  it("stays when its person isn't coming anymore, for the planners", async () => {
    const t = await withTrain();
    const [seat] = (await t.add(t.robin, { person: t.ids.pat, title: "Pat's seat" })).tickets!;
    await t.robin.ok("DELETE", `${t.T}/people/${t.ids.pat}`);
    expect(await t.titles(t.robin)).toEqual(["Pat's seat"]);
    expect((await t.pat.raw("GET", `${t.T}/tickets/${seat.id}`)).status).not.toBe(200);
    expect((await t.pat.ok("GET", t.T) as TripView).tickets ?? []).toEqual([]);
    await t.robin.ok("PATCH", `${t.T}/tickets/${seat.id}`, { title: "A spare seat", person: t.ids.pat });
    await t.robin.ok("PATCH", `${t.T}/tickets/${seat.id}`, { person: t.ids.lee });
    expect(await t.titles(t.lee)).toEqual(["A spare seat"]);
  });
});

describe("which tickets are where", () => {
  const one = (id: string, personId: string | null): Ticket => ({ id, itemId: "train", stayId: null, title: id, personId, addedBy: "robin", type: "application/pdf", name: "", size: 1 });
  const people = [{ id: "robin", planner: true }, { id: "pat", planner: false }, { id: "kit", planner: false, app: "child" }, { id: "gus", planner: false, app: "no" }] as unknown as TripView["people"];
  const tickets = [one("all", null), one("gus's", "gus"), one("pat's", "pat"), one("robin's", "robin")];

  it("keeps your own, everyone's, and a planner those of whoever won't have the app open", () => {
    const carried = (me: string) => tickets.filter((t) => isCarried(t, { me, people })).map((t) => t.id);
    expect(carried("robin")).toEqual(["all", "gus's", "robin's"]);
    expect(carried("pat")).toEqual(["all", "pat's"]);
  });
  it("puts your own first", () => {
    expect(ticketsOn({ me: "robin", people, tickets }, { itemId: "train" }).map((t) => t.id)).toEqual(["robin's", "gus's", "all", "pat's"]);
    expect(carriedOn({ me: "robin", people, tickets }, { itemId: "train" }).map((t) => t.id)).toEqual(["robin's", "gus's", "all"]);
    expect(ticketsOn({ me: "robin", people, tickets }, { itemId: "boat" })).toEqual([]);
  });
  it("says how big a file is", () => { expect([400, 240_300, 999_600, 1_440_000, 5_000_000].map(sizeText)).toEqual(["1 KB", "240 KB", "1 MB", "1.4 MB", "5 MB"]); });
});
