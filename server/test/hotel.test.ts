import { describe, expect, it } from "vitest";
import { type Browser, guest, NO_PET, trip } from "./helpers.ts";
import { hotelPage, type Looker } from "../../shared/facts.ts";
import { bothersOf, hotelAnswer, whyNow } from "../../shared/hotel.ts";
import { waitingOn } from "../../shared/remind.ts";
import { everyoneHappy, partsFor, standing, stillAsked, waitingFor } from "../../shared/rules.ts";
import type { GivenAnswer, Stay, TripView, Wants } from "../../shared/types.ts";
import { noticesFor } from "../../shared/notify.ts";
import { BLANK } from "../src/stays.ts";

const FACTS = { title: "Hotel Ribeira", kind: "hotel", around: "unknown", neighbors: "unknown", spot: "exact", address: "12 Rua da Praia, Porto", town: "Porto", booked: true, checkIn: "2027-07-10", checkOut: "2027-07-13", totalCents: 54000, currency: "EUR", cancelPolicy: "custom", cancelBy: "2027-07-03" };
async function hotel(over: object = {}) {
  const t = await trip(), h = await t.house({ ...FACTS, ...over });
  const say = async (b: Browser, answer: string, bothers: string[] = [], note = "") => b.call("PUT", `${t.T}/stays/${h}/answers`, { whole: true, answer, bothers, note, key: (await t.stay(b, h)).whole });
  const change = (b: object) => t.robin.ok("PATCH", `${t.T}/stays/${h}`, b);
  /** What somebody's answer comes to, as planners see it. */
  const said = async (who: string) => { const s = await t.stay(t.robin, h); return hotelAnswer(partsFor(s, who), s.answers.filter((a) => a.personId === who)); };
  return { ...t, h, say, change, said };
}

describe("a hotel", () => {
  it("is answered all at once", async () => {
    const t = await hotel();
    expect((await t.say(t.pat, "works")).status).toBe(200);
    const s = await t.stay(t.pat, t.h);
    expect(standing(s, t.people[1])).toMatchObject({ left: [] });
    expect(await t.said(t.ids.pat)).toEqual({ answer: "works", bothers: [], note: "" });
    expect(await t.said(t.ids.lee)).toBeNull();
    for (const b of [t.robin, t.lee]) await t.say(b, "works");
    const v = await t.view(t.robin);
    expect(everyoneHappy(v.stays[0], v.people)).toBe(true);
  });
  it("says which of what's there bothers somebody, and the rest works", async () => {
    const t = await hotel();
    expect((await t.say(t.pat, "no")).json.error).toBe("Pick at least one thing that bothers you, so whoever is planning knows what to change.");
    expect((await t.say(t.pat, "no", ["pets"])).status).toBe(400);
    expect((await t.say(t.pat, "no", ["cost", "where"], "It's far from the river, and more than I can spend")).status).toBe(200);
    expect(await t.said(t.ids.pat)).toEqual({ answer: "no", bothers: ["where", "cost"], note: "It's far from the river, and more than I can spend" });
    expect((await t.stay(t.pat, t.h)).answers.map((a) => [a.part, a.answer])).toEqual([["around", "no"], ["room", "works"], ["stairs", "works"], ["nearby", "works"], ["cost", "no"]]);
    await t.say(t.pat, "works");
    expect(await t.said(t.ids.pat)).toEqual({ answer: "works", bothers: [], note: "" });
  });
  it("tells whoever is planning once, with everything that bothers them", async () => {
    const t = await hotel();
    t.db.prepare("INSERT INTO accounts (id, email, created_at) VALUES ('a', 'robin@example.com', '')").run();
    t.db.prepare("UPDATE people SET account_id = 'a' WHERE id = ?").run(t.ids.robin);
    await t.say(t.pat, "unsure", ["cost", "room"], "Is there one with a tub?");
    expect(t.mail).toHaveLength(1);
    for (const words of ["Hotel Ribeira", "Pat's room", "what it costs", "“Is there one with a tub?”"]) expect(t.mail[0].text.toLowerCase()).toContain(words.toLowerCase());
    expect((await t.view(t.robin)).stays[0].answers.filter((a) => a.answer === "unsure").map((a) => [a.part, a.note])).toEqual([["room", "Is there one with a tub?"], ["cost", ""]]);
  });
  it("asks again when something on its page changes, and not for anything else", async () => {
    const t = await hotel();
    const answered = async () => { await t.say(t.pat, "works"); expect(await t.said(t.ids.pat)).not.toBeNull(); };
    await answered();
    for (const b of [{ confirmation: "QX7R2P", phone: "+351 22 555 0100", arriveNote: "Ring the bell" }, { lat: 41.14, lng: -8.61 }, { title: "The Ribeira" }]) { await t.change(b); expect(await t.said(t.ids.pat), JSON.stringify(b)).not.toBeNull(); }
    for (const b of [{ totalCents: 60000 }, { checkOut: "2027-07-14" }, { address: "14 Rua da Praia, Porto" }, { cancelBy: "2027-07-04" }, { rooms: [{ name: "Room 4", bed: "Queen", shower: "own", people: [t.ids.pat] }] }]) {
      await t.change(b);
      expect(await t.said(t.ids.pat), JSON.stringify(b)).toBeNull();
      await answered();
    }
    const [room] = (await t.stay(t.robin, t.h)).rooms;
    await t.change({ rooms: [{ ...room, people: [t.ids.pat, t.ids.lee] }] });
    expect(await t.said(t.ids.pat)).toBeNull();
  });
  it("refuses an answer about what was there before", async () => {
    const t = await hotel(), key = (await t.stay(t.pat, t.h)).whole;
    await t.change({ totalCents: 99000 });
    const r = await t.pat.call("PUT", `${t.T}/stays/${t.h}/answers`, { whole: true, answer: "works", key });
    expect([r.status, r.json.error]).toEqual([409, "This hotel just changed. Take another look, then answer again."]);
  });
  it("counts what was answered one part at a time, before it was one page", async () => {
    const t = await hotel({ kind: "house" });
    for (const p of NO_PET) await t.answer(t.pat, t.h, p, p === "cost" ? "unsure" : "works", p === "cost" ? "Is breakfast in it?" : "");
    await t.change({ kind: "hotel" });
    expect(await t.said(t.ids.pat)).toEqual({ answer: "unsure", bothers: ["cost"], note: "Is breakfast in it?" });
    // A page from before still answers a part at a time.
    await t.answer(t.pat, t.h, "cost");
    expect(await t.said(t.ids.pat)).toMatchObject({ answer: "works" });
  });
  it("gets a house's questions once it turns out to be one, whatever was said about the hotel", async () => {
    const t = await hotel();
    await t.say(t.pat, "works");
    await t.change({ kind: "house" });
    const s = await t.stay(t.pat, t.h);
    expect(standing(s, t.people[1]).left).toEqual(NO_PET);
    expect(s.whole).toBeUndefined();
    expect((await t.pat.call("PUT", `${t.T}/stays/${t.h}/answers`, { whole: true, answer: "works", key: "x" })).status).toBe(409);
  });
  it("can be answered by a planner for somebody, and never over what they said themselves", async () => {
    const t = await hotel(), { pat } = t.ids;
    const forPat = async (answer: string, bothers: string[] = []) => t.robin.call("PUT", `${t.T}/stays/${t.h}/answers`, { whole: true, answer, bothers, person: pat, key: (await t.stay(t.robin, t.h)).wholeFor?.[pat] });
    expect((await forPat("no", ["cost"])).status).toBe(200);
    expect((await t.stay(t.pat, t.h)).answers.every((a) => a.by === t.ids.robin)).toBe(true);
    await t.say(t.pat, "works");
    expect((await forPat("no", ["cost"])).status).toBe(409);
    expect(await t.said(pat)).toMatchObject({ answer: "works" });
    expect((await t.lee.call("PUT", `${t.T}/stays/${t.h}/answers`, { whole: true, answer: "works", person: pat, key: "x" })).status).toBe(403);
  });
});

describe("what's on a hotel's page", () => {
  const stay = { ...BLANK, ...FACTS } as Stay, about: Looker = { room: null, wants: null, mine: null, pets: null, today: "2027-03-01", rates: null };
  const wants: Wants = { around: "town", neighbors: "fine", stairs: "few", shower: "own", more: "" };
  const page = (over: Partial<Stay> = {}, looker: Partial<Looker> = {}) => hotelPage({ ...stay, ...over }, { ...about, ...looker }, "a");
  const labels = (p: ReturnType<typeof page>) => p.sections.flatMap((s) => s.rows.map((r) => r.label));
  it("leaves out what nobody can say about a hotel, until somebody adds it", () => {
    expect(labels(page())).toEqual(["Dates", "Nights", "Address", "Room", "Price", "Full refund until"]);
    expect(labels(page({ around: "town", neighbors: "next", doorSteps: 3, nearby: [{ what: "The river", minutes: 4, how: "walk" }] }))).toEqual(["Dates", "Nights", "Address", "What's around it", "Nearest house", "The river", "Room", "Steps at the front door", "Price", "Full refund until"]);
  });
  it("says that the room, the price and the refund aren't known, instead of leaving them out", () => {
    const p = page({ totalCents: null, cancelPolicy: "", cancelBy: null, address: "", checkIn: null, checkOut: null });
    expect(p.sections.flatMap((s) => s.rows).filter((r) => r.is === "unknown").map((r) => r.label)).toEqual(["Dates", "Address", "Room", "Price", "Refund"]);
  });
  it("still tells somebody how it does on what they asked for", () => {
    expect(page({}, { wants }).asked).toEqual(["In a town", "Few stairs", "Your own shower"].map((label) => ({ label, value: "Don't know yet", is: "unknown" })));
    const room = { id: "r", name: "Room 4", bed: "Queen", steps: 20, shower: "own" as const, note: "", people: ["a", "b"] };
    const p = page({ around: "town", doorSteps: 0 }, { wants, room });
    expect(p.asked).toEqual([{ label: "In a town", value: "Yes" }, { label: "Few stairs", value: "20 steps", is: "off" }, { label: "Your own shower", value: "Yes" }]);
    expect(p.sections[2].rows).toContainEqual({ label: "Sharing with", value: "b", people: ["b"] });
  });
  it("says it about somebody a planner is answering for", () => {
    expect(JSON.stringify(page({}, { wants, name: "Kit" }))).not.toMatch(/\b[Yy]ou/);
  });
  it("only lets them pick what they're asked about", () => {
    expect(bothersOf(NO_PET).map((b) => b.key)).toEqual(["where", "room", "cost"]);
    expect(bothersOf([...NO_PET, "pets"]).map((b) => b.key)).toEqual(["where", "room", "pets", "cost"]);
    // Whoever has answered the rest themselves is only asked about these by a planner.
    expect(bothersOf(["nearby", "cost"])).toEqual([{ key: "where", label: "Where it is", part: "nearby" }, { key: "cost", label: "What it costs", part: "cost" }]);
  });
  it("comes to the strongest thing somebody said about it", () => {
    const given = (over: Partial<Record<string, Partial<GivenAnswer>>>) => NO_PET.map((part) => ({ personId: "a", part, answer: "works", note: "", stale: false, by: null, ...over[part] }) as GivenAnswer);
    expect(hotelAnswer(NO_PET, given({ cost: { answer: "unsure", note: "Pricey" }, nearby: { answer: "no" } }))).toEqual({ answer: "no", bothers: ["where", "cost"], note: "Pricey" });
    expect(hotelAnswer(NO_PET, given({ cost: { stale: true } }))).toBeNull();
  });
  it("says how long there is to cancel it", () => {
    expect(whyNow(stay, false, "2027-03-01")).toBe("Full refund until July 3");
    expect(whyNow(stay, true, "2027-03-01")).toBe("Something changed since you looked.");
    expect([whyNow({ ...stay, cancelPolicy: "none", cancelBy: null }, false, "2027-03-01"), whyNow({ ...stay, kind: "house" }, false, "2027-03-01")]).toEqual(["See if it's right for you.", "See if it's right for you."]);
  });
});

describe("when people stop being asked", () => {
  const TRIP = { startsOn: "2027-07-10" };
  it("is once the trip or the stay starts, or once a booked hotel's money can't come back", () => {
    const stay = { ...BLANK, ...FACTS } as Stay, on = (today: string, over: Partial<Stay> = {}) => stillAsked({ ...stay, ...over }, { ...TRIP, today });
    expect([on("2027-07-03"), on("2027-07-04"), on("2027-07-04", { booked: false }), on("2027-07-04", { kind: "house" })]).toEqual([true, false, true, true]);
    // While nobody knows whether it can be cancelled, people are still asked.
    expect(on("2027-07-04", { cancelPolicy: "", cancelBy: null })).toBe(true);
    expect([on("2027-07-10", { kind: "house" }), on("2027-07-10", { kind: "house", booked: false, checkIn: "2027-07-14", checkOut: "2027-07-16" })]).toEqual([false, false]);
    expect(stillAsked({ ...stay, kind: "house" }, { startsOn: null, today: "2027-07-10" })).toBe(false);
  });
  it("is the same on Home, in reminders and in notifications, and they can still answer", async () => {
    const t = await hotel(), pat = t.people[1];
    const asks = (v: TripView, today: string, instant: Date) => [waitingFor(v.stays, v.people[1], true, { startsOn: v.startsOn, today }).length, waitingOn(v, v.people[1], today).stays.length, noticesFor(v, instant, "America/New_York").filter((n) => n.kind === "you" && n.title.includes("Ribeira")).length];
    const mine = await t.view(t.pat);
    expect(asks(mine, "2027-07-03", new Date("2027-07-03T16:00:00Z"))).toEqual([1, 1, 1]);
    expect(asks(mine, "2027-07-04", new Date("2027-07-04T16:00:00Z"))).toEqual([0, 0, 0]);
    t.clock.now = new Date("2027-07-05T16:00:00Z");
    expect((await t.say(t.pat, "no", ["room"])).status).toBe(200);
    expect(standing(await t.stay(t.pat, t.h), pat).left).toEqual([]);
  });
});

it("is planned around whoever is staying there, like any other place", async () => {
  const t = await hotel({ who: [] });
  await t.change({ who: [t.ids.robin, t.ids.lee] });
  expect((await t.say(t.pat, "works")).status).toBe(409);
  expect(waitingFor((await t.view(t.pat)).stays, guest(t.ids.pat), true, { startsOn: "2027-07-10", today: "2027-03-01" })).toEqual([]);
});
