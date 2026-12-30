import { describe, expect, it } from "vitest";
import { changed, mergeList, mergeRooms } from "../../shared/edits.ts";
import { withHeld } from "../../shared/held.ts";
import type { Room } from "../../shared/types.ts";
import { trip } from "./helpers.ts";

const room = (id: string, people: string[] = [], more: Partial<Room> = {}): Room => ({ id, name: id, bed: "", steps: null, shower: "unknown", note: "", people, ...more });

describe("what a form sends", () => {
  it("is only what was changed on it, with whatever that means nothing without", () => {
    const was = { title: "Van", cents: 5000, currency: "CAD", split: ["a", "b"] };
    expect(changed(was, { ...was })).toEqual({});
    expect(changed(was, { ...was, split: ["a"] })).toEqual({ split: ["a"] });
    expect(changed(was, { ...was, currency: "USD" }, [["cents", "currency"]])).toEqual({ cents: 5000, currency: "USD" });
    // Fields that weren't there when it was opened are sent, and the order an object's fields are in isn't a change.
    expect(changed<Record<string, unknown>>({ a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 }, b: "" })).toEqual({ b: "" });
  });
});

describe("a list two people changed", () => {
  it("keeps what both added, and drops what either took off", () => {
    expect(mergeList(["a", "b"], ["b", "c"], ["a", "b", "d"])).toEqual(["b", "c", "d"]);
    expect(mergeList(["a", "b"], ["b", "a"], ["a", "b"])).toEqual(["b", "a"]);
    expect(mergeList(["a", "b"], ["a", "b"], ["b"])).toEqual(["b"]);
    expect(mergeList(["a"], ["a", "c"], ["a", "c"])).toEqual(["a", "c"]);
  });
});

describe("rooms two people changed", () => {
  const was = [room("front", ["pat"]), room("loft")];
  it("keep both changes to one room, and a room the other one added", () => {
    const sent = [room("front", ["pat"], { bed: "one queen" }), room("loft")];
    const now = [room("front", ["pat"], { steps: 13 }), room("loft"), room("den")];
    expect(mergeRooms(was, sent, now)).toEqual([room("front", ["pat"], { bed: "one queen", steps: 13 }), room("loft"), room("den")]);
  });
  it("drop only the room this person took off", () => {
    expect(mergeRooms(was, [was[0]!], [...was, room("den")]).map((r) => r.id)).toEqual(["front", "den"]);
    // The other one took the loft off, and it wasn't touched here.
    expect(mergeRooms(was, [room("front", ["pat"], { bed: "bunk" }), room("loft")], [was[0]!]).map((r) => [r.id, r.bed])).toEqual([["front", "bunk"]]);
    // It was touched here, so what was typed isn't lost.
    expect(mergeRooms(was, [was[0]!, room("loft", [], { bed: "bunk" })], [was[0]!]).map((r) => [r.id, r.bed])).toEqual([["front", ""], ["loft", "bunk"]]);
  });
  it("put someone where whoever moved them said, in one room only", () => {
    const people = (rooms: Room[]) => rooms.map((r) => [r.id, r.people]);
    // Moved here while the other one put Lee in the front room.
    expect(people(mergeRooms(was, [room("front"), room("loft", ["pat"])], [room("front", ["pat", "lee"]), room("loft")]))).toEqual([["front", ["lee"]], ["loft", ["pat"]]]);
    // Moved there, and not touched here.
    expect(people(mergeRooms(was, was, [room("front"), room("loft", ["pat"])]))).toEqual([["front", []], ["loft", ["pat"]]]);
    // Both moved Pat: the one saving now wins.
    expect(people(mergeRooms(was, [room("front"), room("loft", ["pat"])], [room("front"), room("loft"), room("den", ["pat"])]))).toEqual([["front", []], ["loft", ["pat"]], ["den", []]]);
    // Taken out of the front room here, and put in the loft there.
    expect(people(mergeRooms(was, [room("front"), room("loft")], [room("front"), room("loft", ["pat"])]))).toEqual([["front", []], ["loft", ["pat"]]]);
    // Into a room that's new here.
    expect(people(mergeRooms(was, [room("front"), room("loft"), room("", ["pat"], { name: "new" })], was))).toEqual([["front", []], ["loft", []], ["", ["pat"]]]);
  });
});

describe("two planners with the same thing open", () => {
  it("keep each other's changes to a place", async () => {
    const t = await trip();
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: true });
    const id = await t.house({ totalCents: 90000, currency: "CAD", rooms: [{ name: "Front", people: [t.ids.lee] }].map((r) => ({ bed: "", steps: null, shower: "unknown", note: "", ...r })), nearby: [{ what: "Groceries", minutes: 10, how: "drive" }] });
    // What both pages opened with.
    const { rooms, nearby } = await t.stay(t.robin, id);
    const was = { rooms, nearby };
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { totalCents: 80000, currency: "CAD", booked: true, rooms: [...rooms, { id: "", name: "Loft", bed: "", steps: 13, shower: "own", note: "", people: [t.ids.pat] }], nearby: [...nearby, { what: "Beach", minutes: 5, how: "walk" }], was });
    await t.pat.ok("PATCH", `${t.T}/stays/${id}`, { checkInFrom: "16:00", rooms: [{ ...rooms[0], bed: "one queen" }], nearby: [{ what: "Groceries", minutes: 12, how: "drive" }], was });
    const s = await t.stay(t.robin, id);
    expect([s.totalCents, s.booked, s.checkInFrom]).toEqual([80000, true, "16:00"]);
    expect(s.rooms.map((r) => [r.name, r.bed, r.people])).toEqual([["Front", "one queen", [t.ids.lee]], ["Loft", "", [t.ids.pat]]]);
    expect(s.nearby.map((n) => [n.what, n.minutes])).toEqual([["Groceries", 12], ["Beach", 5]]);
    // A page from before, and Claude, send the whole list, and that's what it becomes.
    await t.pat.ok("PATCH", `${t.T}/stays/${id}`, { rooms: [s.rooms[0]], nearby: [] });
    const after = await t.stay(t.robin, id);
    expect([after.rooms.map((r) => r.name), after.nearby]).toEqual([["Front"], []]);
  });

  it("keep each other's changes to how someone gets there", async () => {
    const t = await trip();
    const path = `${t.T}/travel/${t.ids.pat}`, was = { way: "there", how: "fly", at: "16:20", note: "" };
    await t.pat.ok("PUT", path, was);
    await t.robin.ok("PUT", path, { ...was, at: "18:00", was });
    const held = { method: "PUT", path: `/travel/${t.ids.pat}`, body: { ...was, note: "AC 123", was } };
    const guess = withHeld(await t.view(t.pat), [held]);
    // Twice, as a bad signal might.
    for (let i = 0; i < 2; i++) await t.pat.ok("PUT", path, held.body);
    const now = await t.view(t.pat);
    expect([now.travel, guess]).toEqual([[{ personId: t.ids.pat, way: "there", how: "fly", at: "18:00", note: "AC 123" }], now]);
    // Taken back meanwhile, so all of it is said again. Claude's replaces what was there.
    await t.robin.ok("PUT", path, { way: "there", how: null });
    await t.pat.ok("PUT", path, held.body);
    expect((await t.view(t.pat)).travel).toMatchObject([{ how: "fly", at: "16:20", note: "AC 123" }]);
    await t.pat.ok("PUT", path, { way: "there", how: "bus" });
    expect((await t.view(t.pat)).travel).toMatchObject([{ how: "bus", at: null, note: "" }]);
  });

  it("keep each other's changes to a cost, and refuse amounts that no longer add up", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Gas", cents: 6000, currency: "CAD", paidBy: t.ids.robin, split: [t.ids.robin, t.ids.pat], amounts: { [t.ids.pat]: 5000 } });
    const { id } = (await t.view(t.robin)).costs[0]!;
    const path = `${t.T}/costs/${id}`;
    await t.robin.ok("PATCH", path, { cents: 7000, currency: "CAD" });
    await t.robin.ok("PATCH", path, { title: "Gas and snacks" });
    expect((await t.view(t.pat)).costs[0]).toMatchObject({ title: "Gas and snacks", cents: 7000, amounts: { [t.ids.pat]: 5000 }, paidBy: t.ids.robin, payback: false });
    expect((await t.robin.call("PATCH", path, { cents: 4000, currency: "CAD" })).status).toBe(400);
    await t.robin.ok("PATCH", path, { split: [t.ids.robin], amounts: {} });
    expect((await t.view(t.pat)).costs[0]).toMatchObject({ cents: 7000, split: [t.ids.robin], amounts: {} });
  });

  it("keep each other's changes to a planned cost, the trip and its lists", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/planned`, { title: "Van", cents: 64000, currency: "CAD", split: [] });
    const { id } = (await t.view(t.robin)).planned[0]!;
    await t.robin.ok("PATCH", `${t.T}/planned/${id}`, { cents: 70000, currency: "CAD", each: false });
    await t.robin.ok("PATCH", `${t.T}/planned/${id}`, { title: "Rental van" });
    expect((await t.view(t.robin)).planned[0]).toMatchObject({ title: "Rental van", cents: 70000, split: [] });

    await t.robin.ok("PATCH", t.T, { startsOn: "2027-07-11", endsOn: "2027-07-18" });
    await t.robin.ok("PATCH", t.T, { title: "The far coast" });
    expect(await t.view(t.robin)).toMatchObject({ title: "The far coast", startsOn: "2027-07-11", endsOn: "2027-07-18" });
    // Dates that are there can't be cleared.
    expect((await t.robin.call("PATCH", t.T, { startsOn: "", endsOn: "" })).status).toBe(400);

    await t.robin.ok("PATCH", t.T, { notes: "Car help: 555-0100\n\nPhotos: later" });
    const was = { notes: "Car help: 555-0100\n\nPhotos: later" };
    await t.robin.ok("PATCH", t.T, { notes: `${was.notes}\nKeys: 555-0101`, was });
    await t.robin.ok("PATCH", t.T, { notes: "Car help: 555-0199\n\nPhotos: later", was });
    expect((await t.view(t.pat)).notes).toBe("Car help: 555-0199\n\nPhotos: later\nKeys: 555-0101");

    await t.robin.ok("PATCH", t.T, { currencies: ["CAD", "THB"], was: { currencies: ["CAD"] } });
    await t.robin.ok("PATCH", t.T, { currencies: ["CAD", "JPY"], was: { currencies: ["CAD"] } });
    expect((await t.view(t.robin)).currencies).toEqual(expect.arrayContaining(["CAD", "THB", "JPY"]));
  });
});
