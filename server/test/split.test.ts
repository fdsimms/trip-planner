import { describe, expect, it } from "vitest";
import { notPicked, sameTime, yourDay } from "../../shared/rules.ts";
import { withHeld } from "../../shared/held.ts";
import type { Item } from "../../shared/types.ts";
import { trip, guest } from "./helpers.ts";

const item = (title: string, at: string | null, inFor: string[] = [], out: string[] = [], until: string | null = null): Item =>
  ({ id: title, kind: "do", from: "", to: "", airline: "", flightNumber: "", daysLater: 0, lastDay: null, status: "firm", draftDay: null, title, day: "2027-07-11", at, until, place: "", note: "", url: "", confirmation: "", driveMinutes: null, book: false, bookBy: null, booker: null, addedBy: null, talk: { count: 0, comments: [], unread: [] }, in: inFor, out });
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
    expect(titles(yourDay(day, guest("robin")).mine)).toEqual(["Breakfast", "Hockey"]);
    expect(titles(yourDay(day, guest("pat")).others)).toEqual(["Hockey"]);
    // Lee hasn't said, so both are still theirs to choose from.
    expect(titles(yourDay(day, guest("lee")).mine)).toEqual(["Breakfast", "Hockey", "Dog"]);
    expect(titles(yourDay([item("Museum", null, [], ["lee"])], guest("lee")).others)).toEqual(["Museum"]);
  });
  it("says who hasn't picked, only where there's a choice", () => {
    expect(notPicked([item("Breakfast", "09:00")], people)).toEqual([]);
    expect(notPicked([item("Hockey", "19:00", ["robin"]), item("Dog", "19:00", ["pat"])], people)).toEqual([guest("lee")]);
    // Turning both down is an answer.
    expect(notPicked([item("Hockey", "19:00", ["robin"], ["lee"]), item("Dog", "19:00", ["pat"], ["lee"])], people)).toEqual([]);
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
