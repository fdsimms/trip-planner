import { describe, expect, it } from "vitest";
import { partFacts } from "../../shared/facts.ts";
import { roomDoubts } from "../../shared/parts.ts";
import { partKey } from "../src/seen.ts";
import { stillToBook, toBook, waitingOn } from "../../shared/remind.ts";
import { spanText } from "../../shared/rules.ts";
import { legs } from "../../shared/travel.ts";
import { trip } from "./helpers.ts";

const wants = { around: "either", neighbors: "fine", stairs: "few", shower: "own", more: "" } as const;

describe("what's asked of people", () => {
  it("doesn't ask what they want in a place once every night is booked, or when there are no nights", async () => {
    const t = await trip();
    const pat = async () => { const v = await t.view(t.robin); return { asks: waitingOn(v, v.people[1], "2027-03-01").wants, ready: v.people[1].ready }; };
    expect(await pat()).toEqual({ asks: true, ready: false });
    await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-16" });
    expect((await pat()).asks).toBe(true);
    await t.house({ title: "Last night", booked: true, checkIn: "2027-07-16", checkOut: "2027-07-17" });
    expect((await pat()).asks).toBe(false);
    const day = await trip();
    await day.robin.ok("PATCH", day.T, { startsOn: "2027-07-10", endsOn: "2027-07-10" });
    const v = await day.view(day.robin);
    expect(waitingOn(v, v.people[1], "2027-03-01").wants).toBe(false);
    expect(v.people[1].ready).toBe(true);
  });
});

describe("still to book", () => {
  it("stops once its day is over", () => {
    const boat = { book: true, status: "firm", day: "2027-07-11", lastDay: null } as const, car = { ...boat, lastDay: "2027-07-14" };
    expect([stillToBook(boat, "2027-07-11"), stillToBook(boat, "2027-07-12"), stillToBook(car, "2027-07-14"), stillToBook(car, "2027-07-15"), stillToBook({ ...boat, day: null }, "2027-07-15")]).toEqual([true, false, true, false, true]);
    expect(toBook([], "2027-07-11")).toEqual([]);
  });
});

describe("something over several days", () => {
  it("says what time it ends, on the day it does", () => {
    const car = { day: "2027-07-10", lastDay: "2027-07-13", until: "10:00" };
    expect(["2027-07-10", "2027-07-11", "2027-07-13"].map((d) => spanText(car, d))).toEqual(["Until Tuesday, July 13 at 10:00 AM", "Day 2 of 4", "Last day, until 10:00 AM"]);
    expect(spanText({ ...car, until: null }, "2027-07-13")).toBe("Last day");
  });
});

describe("a room", () => {
  it("says somebody doesn't have one, and keeps an answer given when it said nobody had picked", async () => {
    const t = await trip();
    const id = await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17" });
    const s = await t.stay(t.pat, id);
    const about = { room: null, wants: null, mine: null, pets: null, today: "2027-03-01", rates: null };
    expect(partFacts("room", s, about).rows).toEqual([{ label: "Your room", value: "Don't know yet", is: "unknown" }]);
    expect(partFacts("room", s, { ...about, name: "Pat" }).rows[0].label).toBe("Pat's room");
    // What this came to while it said "Nobody has picked rooms yet", in a sentence.
    expect(partKey("room", { facts: s, rooms: [], photos: [], people: [], pets: [] }, t.ids.pat)).toBe("fa7f041a4b66e036");
  });
  it("tells a planner what about it somebody asked not to have", () => {
    const room = { id: "r", name: "The loft", bed: "Queen", steps: 13, shower: "shared", note: "", people: [] } as const;
    expect(roomDoubts({ doorSteps: 9 }, { ...room, people: [] }, wants, "Gus").map((d) => d.title)).toEqual(["Gus asked for few stairs", "Gus asked for their own shower"]);
    expect(roomDoubts({ doorSteps: 0 }, { ...room, people: [], steps: 0, shower: "own" }, wants, "Gus")).toEqual([]);
    expect(roomDoubts({ doorSteps: null }, { ...room, people: [], steps: null, shower: "unknown" }, wants, "Gus")).toEqual([]);
  });
});

describe("how people are getting there", () => {
  it("keeps what each of them said about it", async () => {
    const t = await trip();
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: "train", at: "14:05", note: "Pick me up, please" });
    await t.lee.ok("PUT", `${t.T}/travel/${t.ids.lee}`, { way: "there", how: "train", at: "14:05" });
    expect(legs(await t.view(t.robin), "there").said.map((l) => ({ people: l.people.map((p) => p.name), notes: l.notes }))).toEqual([{ people: ["Pat", "Lee"], notes: [{ id: t.ids.pat, text: "Pick me up, please" }] }]);
  });
});
