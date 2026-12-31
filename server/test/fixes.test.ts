import { describe, expect, it } from "vitest";
import { stayProblems } from "../../shared/rules.ts";
import { trip, guest } from "./helpers.ts";

describe("moving the trip's dates", () => {
  it("keeps the times of what goes back to the ideas", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { title: "Hockey", day: "2027-07-11", at: "19:00", until: "21:00" });
    await t.robin.ok("PATCH", t.T, { title: "The coast", startsOn: "2027-08-01", endsOn: "2027-08-08" });
    const [idea] = (await t.view(t.robin)).items;
    expect(idea).toMatchObject({ day: null, at: "19:00", until: "21:00" });
    // Editing the idea doesn't lose them either.
    await t.robin.ok("PATCH", `${t.T}/items/${idea.id}`, { note: "Bring a hat" });
    await t.robin.ok("PATCH", `${t.T}/items/${idea.id}`, { day: "2027-08-02" });
    expect((await t.view(t.robin)).items[0]).toMatchObject({ day: "2027-08-02", at: "19:00" });
  });
});

describe("days that have passed", () => {
  // The clock in these tests is March 1, 2027.
  it("can't be asked about or answered by", async () => {
    const t = await trip();
    expect((await t.robin.call("POST", `${t.T}/dates`, { choices: [{ from: "2027-01-01", to: "2027-01-08" }] })).status).toBe(400);
    expect((await t.robin.call("POST", `${t.T}/dates`, { choices: [{ from: "2027-07-01", to: "2027-07-08" }], answerBy: "2027-02-01" })).status).toBe(400);
    expect((await t.robin.call("POST", `${t.T}/questions`, { title: "Which?", options: ["A", "B"], answerBy: "2027-02-01" })).status).toBe(400);
    expect((await t.robin.call("POST", `${t.T}/stays`, { title: "Red house", answerBy: "2027-02-01" })).status).toBe(400);
  });
  it("don't stop an older place being changed", async () => {
    const t = await trip();
    const id = await t.house({ answerBy: "2027-03-10" });
    t.clock.now = new Date(2027, 3, 1, 12);
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { answerBy: "2027-03-10", town: "Gull Cove" });
  });
  it("and something can't be booked after the day it's on", async () => {
    const t = await trip();
    const r = await t.robin.call("POST", `${t.T}/items`, { title: "Boat", day: "2027-07-11", book: true, bookBy: "2027-07-12" });
    expect(r.json.error).toContain("after the day");
  });
});

describe("bookings that don't add up", () => {
  const people = [{ ...guest("r"), name: "Robin" }, { ...guest("p"), name: "Pat" }];
  const stay = (id: string, checkIn: string, checkOut: string, rooms: string[][] = []) => ({ id, title: id, booked: true, shown: true, checkIn, checkOut, who: [] as string[], pets: {}, petLimit: null, rooms: rooms.map((x) => ({ people: x })) });
  const check = (...stays: ReturnType<typeof stay>[]) => stayProblems({ startsOn: "2027-07-10", endsOn: "2027-07-17", people, stays, items: [] }).map((p) => p.text);
  it("says what", () => {
    expect(check(stay("A", "2027-07-10", "2027-07-13"), stay("B", "2027-07-13", "2027-07-17"))).toEqual([]);
    expect(check(stay("A", "2027-07-10", "2027-07-13"), stay("B", "2027-07-12", "2027-07-17"))).toEqual(["A and B are both booked for the night of July 12."]);
    expect(check(stay("A", "2027-07-09", "2027-07-12"))).toEqual(["A is booked for nights that aren't part of the trip."]);
    expect(check(stay("A", "2027-07-10", "2027-07-12", [["r"]]))).toEqual(["No room yet at A: Pat."]);
    expect(check(stay("A", "2027-07-10", "2027-07-12", [[]]))).toEqual([]);
    expect(check({ ...stay("A", "2027-07-10", "2027-07-12"), shown: false })).toEqual(["A is booked, but only planners can see it."]);
  });
});
