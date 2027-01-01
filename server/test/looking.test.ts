import { describe, expect, it } from "vitest";
import { NO_PET, PNG, trip, guest } from "./helpers.ts";
import { partFacts, type Row } from "../../shared/facts.ts";
import { compareCells } from "../../shared/parts.ts";
import { everyoneHappy, openNights, share, standing, stayOn, waitingFor } from "../../shared/rules.ts";
import type { Part, Room, StayFacts, Wants } from "../../shared/types.ts";
import { BLANK } from "../src/stays.ts";

const wants: Wants = { around: "nature", neighbors: "far", stairs: "few", shower: "own", more: "" };
const room: Room = { id: "r", name: "the front room", bed: "a queen", steps: 13, shower: "shared", note: "", people: [] };
const six = ["a", "b", "c", "d", "e", "f"].map(guest);
const each = (facts: object) => share({ ...BLANK, ...facts }, six, "a");
const facts = (part: Part, over: Partial<StayFacts>, r: Room | null = room, w: Wants | null = wants) => partFacts(part, { ...BLANK, ...over }, { room: r, wants: w, mine: each(over), pets: null, today: "2027-03-01", rates: null });
const off = (rows: Row[]) => rows.filter((r) => r.is === "off");

describe("checking a house against what someone wants", () => {
  it("says a town isn't nature, and that the edge of one isn't either", () => {
    expect(facts("around", { around: "town", neighbors: "far", spot: "exact" }).asked).toEqual([{ label: "In nature", value: "In a town", is: "off" }, { label: "Not close to other houses", value: "Yes" }]);
    expect(facts("around", { around: "edge", neighbors: "far", spot: "exact" }).asked[0]).toEqual({ label: "In nature", value: "Edge of a town", is: "off" });
    expect(off(facts("around", { around: "alone", neighbors: "far", spot: "exact" }).asked)).toEqual([]);
    expect(facts("around", { around: "town", neighbors: "next", spot: "exact" }, room, null).asked).toEqual([]);
  });
  it("says what nobody knows, even to someone who hasn't said what they want", () => {
    for (const part of NO_PET) expect(facts(part, {}, null, null).rows.filter((r) => r.is === "unknown" && r.value === "Don't know yet").length, part).toBeGreaterThan(0);
    for (const part of NO_PET) expect(off(facts(part, {}, null, null).rows), part).toEqual([]);
    expect(facts("around", { around: "alone", neighbors: "far", spot: "rough" }).rows).toEqual([{ label: "What's around it", value: "On its own" }, { label: "Nearest house", value: "Out of sight" }, { label: "Exact address", value: "Don't know yet", is: "unknown" }]);
    // What they asked for is said not to be known too, above everything else.
    expect(facts("stairs", {}).asked).toEqual([{ label: "Few stairs", value: "Don't know yet", is: "unknown" }, { label: "Your own shower", value: "Shared", is: "off" }]);
  });
  it("counts the steps at the door and up to their own room", () => {
    expect(facts("stairs", { doorSteps: 0 }, { ...room, steps: 3, shower: "own" }).asked).toEqual([{ label: "Few stairs", value: "3 steps" }, { label: "Your own shower", value: "Yes" }]);
    expect(facts("stairs", { doorSteps: 1 }, { ...room, steps: 3, shower: "own" }).asked[0]).toEqual({ label: "Few stairs", value: "4 steps", is: "off" });
    expect(facts("stairs", { doorSteps: 0 }, { ...room, steps: 0 }).rows.map((r) => r.value)).toEqual(["None", "None", "Shared"]);
    expect(compareCells({ ...BLANK, doorSteps: 0 }, { ...room, steps: 0 }, wants, null, null).steps).toEqual({ text: "None", flag: null });
  });
  it("marks the same things in the table as on the house's own page", () => {
    const over = { ...BLANK, around: "town" as const, neighbors: "next" as const, spot: "exact" as const, doorSteps: 4, totalCents: 120000, cancelBy: "2027-06-10" };
    const c = compareCells(over, room, wants, each(over), null);
    expect(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.flag]))).toEqual({ around: "off", neighbors: "off", spot: null, steps: "off", shower: "off", cost: null, cancel: null });
    expect(c.cost.text).toBe("$200 CAD");
    expect(NO_PET.flatMap((p) => { const f = facts(p, over); return off([...f.asked, ...f.rows]); })).toHaveLength(4);
  });
  it("says what their part of the price is, and how it's worked out", () => {
    expect(facts("cost", { totalCents: 120000, checkIn: "2027-07-10", checkOut: "2027-07-13", cancelPolicy: "none", costNote: "With cleaning" })).toEqual({ asked: [], notes: ["With cleaning"], rows: [
      { label: "Your part", value: "$200 CAD", big: true }, { label: "For you, a night", value: "$66.67 CAD" }, { label: "Nights", value: "3" }, { label: "The whole place", value: "$1,200 CAD" }, { label: "Refund", value: "None", is: "off" }] });
    const some = share({ ...BLANK, totalCents: 90000, checkIn: "2027-07-10", checkOut: "2027-07-13" }, [guest("a"), { ...guest("b"), leaves: "2027-07-11" }], "b");
    expect(partFacts("cost", { ...BLANK, totalCents: 90000 }, { room: null, wants: null, mine: some, pets: null, today: "2027-03-01", rates: null }).rows.slice(0, 3)).toEqual([{ label: "Your part", value: "$150 CAD", big: true }, { label: "Your nights", value: "1 of 3" }, { label: "How it's split", value: "Night by night" }]);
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
    expect(waitingFor(v.stays, v.people[1], true, { startsOn: v.startsOn, today: "2027-03-01" }).map((s) => s.id)).toEqual([c, b, a]);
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
