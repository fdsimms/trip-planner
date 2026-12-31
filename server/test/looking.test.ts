import { describe, expect, it } from "vitest";
import { NO_PET, PNG, trip, guest } from "./helpers.ts";
import { compareCells, partText } from "../../shared/parts.ts";
import { everyoneHappy, openNights, share, standing, stayOn, waitingFor } from "../../shared/rules.ts";
import { type Part, type Room, type Wants } from "../../shared/types.ts";
import { BLANK } from "../src/stays.ts";

const wants: Wants = { around: "nature", neighbors: "far", stairs: "few", shower: "own", more: "" };
const room: Room = { id: "r", name: "the front room", bed: "a queen", steps: 13, shower: "shared", note: "", people: [] };
const six = ["a", "b", "c", "d", "e", "f"].map(guest);
const each = (facts: object) => share({ ...BLANK, ...facts }, six, "a");
const flags = (part: Part, facts: object, r: Room | null = room, w: Wants | null = wants) => partText(part, { ...BLANK, ...facts }, r, w, each(facts), null).flags;

describe("checking a house against what someone wants", () => {
  it("says a town isn't nature, and that the edge of one isn't either", () => {
    expect(flags("around", { around: "town", neighbors: "far", spot: "exact" })).toEqual([{ kind: "off", title: "You asked for nature, not a town", text: "This one is in a town." }]);
    expect(flags("around", { around: "edge", neighbors: "far", spot: "exact" })[0].text).toBe("This one is at the edge of a town.");
    expect(flags("around", { around: "alone", neighbors: "far", spot: "exact" })).toEqual([]);
    expect(flags("around", { around: "town", neighbors: "next", spot: "exact" }, room, null)).toEqual([]);
  });
  it("says what nobody knows, even to someone who hasn't said what they want", () => {
    for (const part of NO_PET) expect(flags(part, {}, null, null).every((f) => f.kind === "unknown"), part).toBe(true);
    for (const part of NO_PET) expect(flags(part, {}, null, null).length, part).toBeGreaterThan(0);
    expect(flags("around", { around: "alone", neighbors: "far", spot: "rough" })[0].title).toBe("We don't have the exact address yet");
  });
  it("counts the steps at the door and up to their own room", () => {
    expect(flags("stairs", { doorSteps: 0 }, { ...room, steps: 3, shower: "own" })).toEqual([]);
    expect(flags("stairs", { doorSteps: 1 }, { ...room, steps: 3, shower: "own" })[0].text).toBe("There are 4 steps from outside to your room.");
    expect(compareCells({ ...BLANK, doorSteps: 0 }, { ...room, steps: 0 }, wants, null).steps).toEqual({ text: "None", flag: null });
  });
  it("marks the same things in the table as on the house's own page", () => {
    const facts = { ...BLANK, around: "town" as const, neighbors: "next" as const, spot: "exact" as const, doorSteps: 4, totalCents: 120000, cancelBy: "2027-06-10" };
    const c = compareCells(facts, room, wants, each(facts));
    expect(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.flag]))).toEqual({ around: "off", neighbors: "off", spot: null, steps: "off", shower: "off", cost: null, cancel: null });
    expect(c.cost.text).toBe("$200 CAD");
    expect(NO_PET.flatMap((p) => partText(p, facts, room, wants, each(facts), null).flags).filter((f) => f.kind === "off")).toHaveLength(4);
  });
});

describe("a yes only counts for what someone saw", () => {
  it("goes stale when that part changes, and only that part", async () => {
    const t = await trip();
    const h = await t.house();
    for (const p of NO_PET) expect((await t.answer(t.pat, h, p)).status).toBe(200);
    const pat = async () => standing(await t.stay(t.robin, h), t.people[1]).left;
    expect(await pat()).toEqual([]);
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { answerBy: "2027-06-01", arriveNote: "Key under the mat" });
    expect(await pat()).toEqual([]);
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { address: "12 Harbour Road" });
    expect(await pat()).toEqual(["around"]);
    await t.answer(t.pat, h, "around");
    await t.robin.ok("POST", `${t.T}/stays/${h}/photos?kind=above`, PNG);
    expect(await pat()).toEqual(["around"]);
  });
  it("asks again only the person whose room changed", async () => {
    const t = await trip();
    const h = await t.house();
    const front = { name: "the front room", bed: "a queen", steps: 13, shower: "shared", note: "" };
    const v = await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { rooms: [{ ...front, people: [t.ids.pat] }, { ...front, name: "the den", people: [t.ids.lee] }] });
    await t.answer(t.pat, h, "room");
    await t.answer(t.lee, h, "room");
    const rooms = v.stays[0].rooms;
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { rooms: [{ ...rooms[0], bed: "two singles" }, rooms[1]] });
    const s = await t.stay(t.robin, h);
    expect(s.answers.map((a) => [a.personId, a.stale])).toEqual([[t.ids.pat, true], [t.ids.lee, false]]);
  });
  it("refuses an answer about something that just changed", async () => {
    const t = await trip();
    const h = await t.house();
    const old = (await t.stay(t.pat, h)).keys.around;
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { around: "alone" });
    const r = await t.pat.call("PUT", `${t.T}/stays/${h}/answers`, { part: "around", answer: "works", key: old });
    expect([r.status, r.json.error]).toEqual([409, "This part just changed. Take another look, then answer again."]);
  });
  it("suits everyone only when each person has looked at all of it and nobody is unsure", async () => {
    const t = await trip();
    const h = await t.house();
    const happy = async () => { const v = await t.view(t.robin); return everyoneHappy(v.stays[0], v.people); };
    for (const b of [t.robin, t.pat, t.lee]) for (const p of NO_PET) if (!(b === t.lee && p === "cost")) await t.answer(b, h, p);
    expect(await happy()).toBe(false);
    await t.answer(t.lee, h, "cost", "unsure");
    expect(await happy()).toBe(false);
    await t.answer(t.lee, h, "cost");
    expect(await happy()).toBe(true);
  });
  it("shows a place to everyone before anyone has said what's around it", async () => {
    const t = await trip();
    expect((await t.robin.call("POST", `${t.T}/stays`, { title: "Mystery", shown: true })).status).toBe(200);
  });
  it("puts the house to answer about soonest first", async () => {
    const t = await trip();
    const [a, b, c] = [await t.house(), await t.house({ answerBy: "2027-05-01" }), await t.house({ answerBy: "2027-04-01" })];
    const v = await t.view(t.pat);
    expect(waitingFor(v.stays, v.people[1], true).map((s) => s.id)).toEqual([c, b, a]);
  });
});

it("knows where you sleep each night, and which nights are open", () => {
  const stays = [{ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-12", who: [] }, { booked: false, checkIn: "2027-07-12", checkOut: "2027-07-14", who: [] }];
  const people = [guest("r")];
  expect(stayOn(stays, "2027-07-11", guest("r"))).toBe(stays[0]);
  expect(stayOn(stays, "2027-07-12", guest("r"))).toBeUndefined();
  expect(openNights({ startsOn: "2027-07-10", endsOn: "2027-07-14", people, stays, items: [] })).toEqual(["2027-07-12", "2027-07-13"]);
  expect(openNights({ startsOn: "2027-07-10", endsOn: "2027-07-10", people, stays: [], items: [] })).toEqual([]);
});

it("refuses what isn't a picture, a web link or a real date", async () => {
  const t = await trip();
  const h = await t.house();
  expect((await t.robin.call("POST", `${t.T}/stays/${h}/photos?kind=road`, new TextEncoder().encode("<svg onload=alert(1)>"))).status).toBe(400);
  expect((await t.robin.call("PATCH", `${t.T}/stays/${h}`, { url: "javascript:alert(1)" })).status).toBe(400);
  expect((await t.robin.call("PATCH", `${t.T}/stays/${h}`, { checkIn: "2027-02-30" })).status).toBe(400);
  expect((await t.robin.call("PATCH", `${t.T}/stays/${h}`, { checkIn: "2027-07-12", checkOut: "2027-07-12" })).status).toBe(400);
  expect((await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { url: "airbnb.ca/rooms/1" })).stays[0].url).toBe("https://airbnb.ca/rooms/1");
});

describe("the door code", () => {
  it("is saved for getting in, and doesn't undo anyone's yes", async () => {
    const t = await trip();
    const h = await t.house();
    for (const p of NO_PET) expect((await t.answer(t.pat, h, p)).status).toBe(200);
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { doorCode: "4821#" });
    const stay = await t.stay(t.pat, h);
    expect(stay.doorCode).toBe("4821#");
    expect(standing(stay, t.people[1]).left).toEqual([]);
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { booked: true });
    expect((await t.stay(t.robin, h)).doorCode).toBe("4821#");
  });
});
