import { describe, expect, it } from "vitest";
import { aboardDuring, doubleBooked, landingsOn, notPicked, planProblems, sameTime, yourDay } from "../../shared/rules.ts";
import { withHeld } from "../../shared/held.ts";
import type { Away, Item } from "../../shared/types.ts";
import { trip, guest } from "./helpers.ts";

const item = (title: string, at: string | null, inFor: string[] = [], out: string[] = [], until: string | null = null): Item =>
  ({ id: title, kind: "do", activity: null, from: "", to: "", airline: "", flightNumber: "", daysLater: 0, lastDay: null, status: "firm", draftDay: null, title, day: "2027-07-11", at, until, place: "", note: "", url: "", confirmation: "", driveMinutes: null, book: false, bookBy: null, booker: null, addedBy: null, talk: { count: 0, comments: [], unread: [] }, in: inFor, out });
const titles = (l: Item[]) => l.map((i) => i.title);
const people = ["robin", "pat", "lee"].map(guest);

describe("splitting up", () => {
  it("knows what's at the same time", () => {
    expect(sameTime(item("a", "19:00"), item("b", "19:30"))).toBe(true);
    expect(sameTime(item("a", "19:00"), item("b", "20:00"))).toBe(false);
    expect(sameTime(item("a", "22:00", [], [], "01:00"), item("b", "23:00"))).toBe(true);
    expect(sameTime(item("a", null), item("b", null))).toBe(false);
    expect(sameTime(item("a", "19:00"), { ...item("b", "19:00"), day: "2027-07-12" })).toBe(false);
  });
  it("gives each person their own day", () => {
    const day = [item("Breakfast", "09:00"), item("Hockey", "19:00", ["robin"]), item("Dog", "19:00", ["pat"])];
    expect(titles(yourDay(day, guest("robin"), people).mine)).toEqual(["Breakfast", "Hockey"]);
    expect(titles(yourDay(day, guest("pat"), people).others)).toEqual(["Hockey"]);
    // Lee hasn't said, so both are still theirs to choose from.
    expect(titles(yourDay(day, guest("lee"), people).mine)).toEqual(["Breakfast", "Hockey", "Dog"]);
    expect(titles(yourDay([item("Museum", null, [], ["lee"])], guest("lee"), people).others)).toEqual(["Museum"]);
  });
  it("says what someone is in for twice at one time", () => {
    const day = [item("Walk", "14:00", ["robin"]), item("Kayak", "14:30", ["robin", "pat"]), item("Fish", "18:30", ["robin"]), { ...item("Fly", "14:00", ["robin"]), kind: "flight" as const }];
    expect(titles(doubleBooked(day, "robin", day[0]))).toEqual(["Kayak"]);
    expect(titles(doubleBooked(day, "robin", day[1]))).toEqual(["Walk"]);
    expect(doubleBooked(day, "pat", day[1])).toEqual([]);
    expect(doubleBooked(day, "lee", day[0])).toEqual([]);
    expect(doubleBooked(day, "robin", day[3])).toEqual([]);
  });
  it("says who hasn't picked, only where there's a choice", () => {
    expect(notPicked([item("Breakfast", "09:00")], people)).toEqual([]);
    expect(notPicked([item("Hockey", "19:00", ["robin"]), item("Dog", "19:00", ["pat"])], people)).toEqual([guest("lee")]);
    // A child isn't asked, so nobody waits for them.
    expect(notPicked([item("Hockey", "19:00", ["robin"]), item("Dog", "19:00", ["pat"])], [...people.slice(0, 2), { ...people[2], app: "child" as const }])).toEqual([]);
    // Turning both down is an answer.
    expect(notPicked([item("Hockey", "19:00", ["robin"], ["lee"]), item("Dog", "19:00", ["pat"], ["lee"])], people)).toEqual([]);
  });
  it("leaves a flight, a train, a bus or a boat to whoever is in for it, and where it lands", () => {
    for (const kind of ["flight", "train", "bus", "boat"] as const) {
      const home = { ...item("Home", "12:20", ["robin"], [], "16:50"), kind, daysLater: 1 }, { mine, others } = yourDay([home], people[1], people);
      expect([titles(mine), titles(others)]).toEqual([[], ["Home"]]);
      expect([people[0], people[1]].map((p) => landingsOn([home], p, { day: "2027-07-12" }).length)).toEqual([1, 0]);
      // Nobody has said, so it's everyone's. Something that isn't travel stays everyone's whoever is in for it.
      expect(titles(yourDay([{ ...home, in: [] }], people[1], people).mine)).toEqual(["Home"]);
      expect(titles(yourDay([{ ...home, kind: "do", daysLater: 0 }], people[1], people).mine)).toEqual(["Home"]);
    }
  });
  describe("when a flight is late", () => {
    const all = ["robin", "pat", "lee"];
    const flight = (inFor: string[], kind: Item["kind"] = "flight") => ({ ...item("Fly", "12:20", inFor, [], "16:50"), kind });
    const van = (inFor: string[] = [], out: string[] = []) => ({ ...item("Pick up the van", "14:30", inFor, out), kind: "car" as const });
    const mine = (day: Item[], who: (Away & { id: string })[] = people) => who.map((p) => titles(yourDay(day, p, who).mine).length);

    it("keeps what nobody else is there to do on everyone's day, and says so", () => {
      const day = [flight(all), van()];
      expect(mine(day)).toEqual([2, 2, 2]);
      expect(aboardDuring(day, people[0], people, day[1])).toBe(day[0]);
      expect(planProblems({ items: day, people })).toEqual([{ itemId: "Pick up the van", day: "2027-07-11", text: "Pick up the van is at the same time as Fly.", title: "Two things at the same time", facts: ["Pick up the van", "Fly"], who: [] }]);
      expect(planProblems({ items: [flight(all), { ...van(), at: "17:30" }], people })).toEqual([]);
    });
    it("leaves it to someone who's there and free", () => {
      const day = [flight(["robin", "pat"]), van()];
      // The flight is only Robin's and Pat's, and the van is Lee's.
      expect(mine(day)).toEqual([1, 1, 1]);
      expect(planProblems({ items: day, people })).toEqual([]);
      // Lee gets there the day after, so nobody is.
      const late = [people[0], people[1], { ...people[2], arrives: "2027-07-12" }];
      expect(mine(day, late)).toEqual([2, 2, 0]);
      expect(planProblems({ items: day, people: late })).toHaveLength(1);
    });
    it("says so about something they're in for, whoever else is free", () => {
      expect(planProblems({ items: [flight(["robin", "pat"]), van(["robin"])], people })).toHaveLength(1);
      expect(mine([flight(["robin", "pat"]), van(["robin"])])).toEqual([2, 1, 1]);
    });
    it("takes being in for both a train and lunch as lunch on the train", () => {
      const lunch = (inFor: string[] = []) => ({ ...item("Lunch", "13:00", inFor), kind: "eat" as const });
      expect(planProblems({ items: [flight(all, "train"), lunch()], people })).toHaveLength(1);
      expect(planProblems({ items: [flight(all, "train"), lunch(all)], people })).toEqual([]);
      expect(mine([flight(all, "train"), lunch()])).toEqual([2, 2, 2]);
    });
    it("isn't a choice between the two when nobody has said they're on the flight", () => {
      const day = [flight([]), van()];
      expect(planProblems({ items: day, people })).toHaveLength(1);
      expect(notPicked(day, people)).toEqual([]);
      // A boat trip can be one.
      expect(notPicked([flight([], "boat"), van()], people)).toEqual(people);
    });
    it("knows an overnight one is still in the air the next morning", () => {
      const red = (inFor: string[] = all) => ({ ...item("Fly", "18:30", inFor, [], "08:40"), kind: "flight" as const, daysLater: 1 });
      const tour = (at: string, inFor: string[] = []) => ({ ...item("Tour", at, inFor), day: "2027-07-12" });
      expect(planProblems({ items: [red(), tour("08:30")], people })).toMatchObject([{ itemId: "Tour", day: "2027-07-12", facts: ["Tour", "Fly"] }]);
      expect(planProblems({ items: [red([]), tour("08:30")], people })).toHaveLength(1);
      expect(planProblems({ items: [red(), tour("08:40")], people })).toEqual([]);
      expect(planProblems({ items: [red(["robin", "pat"]), tour("08:30")], people })).toEqual([]);
      expect(planProblems({ items: [red(), { ...tour("08:30"), day: "2027-07-13" }], people })).toEqual([]);
      // The draft's days are counted the same way, and never against a date.
      const draft = (i: Item, draftDay: number) => ({ ...i, day: null, draftDay });
      expect(planProblems({ items: [draft(red(), 1), draft(tour("08:30"), 2)], people })).toHaveLength(1);
      expect(planProblems({ items: [red(), draft(tour("08:30"), 2)], people })).toEqual([]);
      // Something late the evening before runs into one that leaves after midnight.
      expect(planProblems({ items: [item("Bar", "22:00", [], [], "01:30"), { ...item("Fly", "00:45", all, [], "03:00"), day: "2027-07-12", kind: "flight" }], people })).toHaveLength(1);
    });
    it("lets something skipped, or that everyone turned down, go", () => {
      expect(planProblems({ items: [flight(all), { ...van(), status: "skipped" }], people })).toEqual([]);
      expect(planProblems({ items: [flight(all), van([], all)], people })).toEqual([]);
      expect(mine([flight(all), van([], all)])).toEqual([1, 1, 1]);
    });
    it("still leaves out what everyone picked something else over", () => {
      expect(mine([item("Hike", "10:00", all), item("Museum", "10:00")])).toEqual([1, 1, 1]);
    });
  });
  it("lets a planner pick for someone, and nobody else", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { title: "Hockey", day: "2027-07-11", at: "19:00" });
    const path = `${t.T}/items/${(await t.view(t.robin)).items[0].id}/coming`;
    await t.robin.ok("PUT", path, { coming: false, person: t.ids.pat });
    expect((await t.view(t.pat)).items[0].out).toEqual([t.ids.pat]);
    expect((await t.pat.call("PUT", path, { coming: true, person: t.ids.lee })).status).toBe(403);
    expect((await t.robin.call("PUT", path, { coming: true, person: "nobody" })).status).toBe(404);
    // Theirs to change again, and it's left out of their calendar until they do.
    const ics = async () => (await t.pat.raw("GET", `${t.T}/calendar.ics`)).text();
    expect(await ics()).not.toContain("Hockey");
    await t.pat.ok("PUT", path, { coming: true });
    expect(await ics()).toContain("Hockey");
  });
  it("shows a pick for someone else while it waits for a signal", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { title: "Hockey", day: "2027-07-11" });
    const before = await t.view(t.robin);
    const after = withHeld(before, [{ method: "PUT", path: `/items/${before.items[0].id}/coming`, body: { coming: true, person: t.ids.lee } }]);
    expect(after.items[0].in).toEqual([t.ids.lee]);
  });
});
