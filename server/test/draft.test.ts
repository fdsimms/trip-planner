import { describe, expect, it } from "vitest";
import { plannedLines, plannedShare } from "../../shared/costs.ts";
import { withHeld } from "../../shared/held.ts";
import { outsideDays, sameTime, isIdea } from "../../shared/rules.ts";
import { setup, trip } from "./helpers.ts";

/** A trip with no dates, planned by Robin, with Pat on it. */
async function undated() {
  const s = setup();
  const [robin, pat] = [s.browser(), s.browser()];
  const { id } = await robin.ok("POST", "/trips", { title: "The lake", name: "Robin", others: ["Pat"] });
  const T = `/trips/${id}`;
  await pat.ok("POST", "/enter", { token: (await robin.ok("GET", T)).people[1].token });
  const view = () => robin.ok("GET", T);
  const add = (title: string, more: object = {}) => robin.ok("POST", `${T}/items`, { title, ...more });
  return { ...s, T, robin, pat, view, add };
}

describe("a draft before there are dates", () => {
  it("puts things on days, which only planners can", async () => {
    const s = await undated();
    await s.add("Fly out", { draftDay: 1, at: "16:20" });
    expect((await s.view()).draftDays).toBe(1);
    expect((await s.view()).items[0]).toMatchObject({ draftDay: 1, day: null, at: "16:20", in: [] });
    expect((await s.pat.call("POST", `${s.T}/items`, { title: "Swim", draftDay: 1 })).status).toBe(403);
    expect((await s.pat.call("DELETE", `${s.T}/items/${(await s.view()).items[0].id}`)).status).toBe(403);
    expect((await s.pat.call("PATCH", s.T, { draftDays: 3 })).status).toBe(403);
    await s.robin.ok("PATCH", s.T, { draftDays: 3 });
    expect((await s.view()).draftDays).toBe(3);
    expect((await s.robin.call("PATCH", s.T, { draftDays: 0 })).status).toBe(409);
  });

  it("stays on its day when a page from before changes it", async () => {
    const s = await undated();
    await s.add("Hike", { draftDay: 2 });
    const [item] = (await s.view()).items;
    await s.robin.ok("PATCH", `${s.T}/items/${item.id}`, { title: "Long hike", day: "" });
    expect((await s.view()).items[0]).toMatchObject({ title: "Long hike", draftDay: 2 });
    await s.robin.ok("PATCH", `${s.T}/items/${item.id}`, { draftDay: null });
    expect((await s.view()).items[0].draftDay).toBeNull();
  });

  it("becomes real days when the dates are picked, and what doesn't fit is an idea again", async () => {
    const s = await undated();
    await s.add("Arrive", { draftDay: 1 });
    await s.add("Canoe", { draftDay: 4, at: "10:00" });
    await s.robin.ok("POST", `${s.T}/dates`, { choices: [{ from: "2027-07-10", to: "2027-07-12" }] });
    const [choice] = (await s.view()).dates.choices;
    await s.robin.ok("POST", `${s.T}/dates/${choice.id}/pick`, {});
    const v = await s.view();
    expect(v.draftDays).toBe(0);
    expect(v.items.map((i: any) => [i.title, i.day, i.draftDay, i.at])).toEqual([["Arrive", "2027-07-10", null, null], ["Canoe", null, null, "10:00"]]);
    expect((await s.robin.call("POST", `${s.T}/items`, { title: "Late", draftDay: 1 })).status).toBe(400);
  });

  it("knows what's on different days of it", () => {
    const on = (draftDay: number) => ({ kind: "do" as const, status: "firm" as const, day: null, draftDay, at: "19:00", until: null });
    expect(sameTime(on(1), on(1))).toBe(true);
    expect(sameTime(on(1), on(2))).toBe(false);
    expect(isIdea(on(1))).toBe(false);
    expect(outsideDays([on(2), on(4)], "2027-07-10", "2027-07-11")).toEqual([on(4)]);
  });
});

describe("planned costs", () => {
  it("counts them and booked houses everyone can see, apart from who owes whom", async () => {
    const s = await trip();
    await s.house({ totalCents: 90000, currency: "CAD", booked: true });
    await s.house({ title: "Hidden", totalCents: 50000, booked: true, shown: false });
    await s.house({ title: "Not booked", totalCents: 40000 });
    await s.robin.ok("POST", `${s.T}/planned`, { title: "Car", cents: 60000, currency: "CAD", split: [] });
    await s.robin.ok("POST", `${s.T}/planned`, { title: "Food", cents: 5000, each: true, currency: "USD", split: [s.ids.pat, s.ids.lee] });
    for (const b of [s.robin, s.pat]) {
      const v = await s.view(b);
      const lines = plannedLines(v);
      expect(lines.map((l) => [l.title, l.cents])).toEqual([["Blue house", 90000], ["Car", 60000], ["Food", 10000]]);
      expect(plannedShare(lines, s.ids.pat)).toEqual([{ currency: "CAD", cents: 50000 }, { currency: "USD", cents: 5000 }]);
      expect(v.costs).toEqual([]);
    }
  });

  it("is changed only by planners, and counts whoever joins later in what's for everyone", async () => {
    const s = await trip();
    expect((await s.pat.call("POST", `${s.T}/planned`, { title: "Car", cents: 100, currency: "CAD", split: [] })).status).toBe(403);
    await s.robin.ok("POST", `${s.T}/planned`, { title: "Car", cents: 100, currency: "CAD", split: [s.ids.robin, s.ids.pat, s.ids.lee] });
    await s.robin.ok("POST", `${s.T}/planned`, { title: "Pat's flight", cents: 100, currency: "CAD", split: [s.ids.pat] });
    const [car] = (await s.view(s.robin)).planned;
    expect(car.split).toEqual([]);
    expect((await s.pat.call("DELETE", `${s.T}/planned/${car.id}`)).status).toBe(403);
    await s.robin.ok("DELETE", `${s.T}/people/${s.ids.pat}`);
    expect((await s.view(s.robin)).planned.map((p) => p.title)).toEqual(["Car"]);
  });

  it("comes off the list once it's paid, and only a planner can do that", async () => {
    const s = await trip();
    await s.robin.ok("POST", `${s.T}/planned`, { title: "Car", cents: 60000, currency: "CAD", split: [] });
    const planned = (await s.view(s.robin)).planned[0].id;
    const paid = { title: "Car", cents: 58000, currency: "CAD", paidBy: s.ids.pat, split: [s.ids.robin, s.ids.pat], planned };
    expect((await s.pat.call("POST", `${s.T}/costs`, paid)).status).toBe(403);
    expect((await s.view(s.robin)).costs).toEqual([]);
    const held = { method: "POST", path: "/costs", body: { ...paid, id: "held-cost-12" } };
    expect(withHeld(await s.view(s.robin), [held]).planned).toEqual([]);
    await s.robin.ok("POST", `${s.T}/costs`, held.body);
    await s.robin.ok("POST", `${s.T}/costs`, held.body);
    const v = await s.view(s.robin);
    expect([v.planned.length, v.costs.length]).toEqual([0, 1]);
  });
});
