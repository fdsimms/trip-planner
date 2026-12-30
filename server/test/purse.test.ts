import { describe, expect, it } from "vitest";
import { inParts, leftToPay, plannedLines, settleUp, shares } from "../../shared/costs.ts";
import { othersPay, ownSums } from "../../shared/off.ts";
import { pursesOf, sharing } from "../../shared/purse.ts";
import { withHeld } from "../../shared/held.ts";
import type { Cost } from "../../shared/types.ts";
import { trip } from "./helpers.ts";

const cost = (paidBy: string, cents: number, split: string[], more: Partial<Cost> = {}): Cost => ({ id: `${paidBy}${cents}`, title: "Something", cents, currency: "CAD", paidBy, split, amounts: {}, payback: false, addedBy: null, ...more });

describe("money that came back", () => {
  it("is shared like it was paid", () => {
    const ferry = cost("a", 9000, ["a", "b", "c"]);
    expect(settleUp([ferry, cost("a", -9000, ["a", "b", "c"])], {})).toEqual([]);
    // Whoever it went to owes the others their part.
    expect(settleUp([cost("a", -9000, ["a", "b", "c"])], {})).toEqual([{ from: "a", to: "b", cents: 3000, currency: "CAD" }, { from: "a", to: "c", cents: 3000, currency: "CAD" }]);
    expect([...shares(cost("a", -100, ["a", "b", "c"])).values()].reduce((x, y) => x + y)).toBe(-100);
    expect([...shares(cost("a", -5000, ["a", "b"], { amounts: { b: -2000 } }))]).toEqual([["b", -2000], ["a", -3000]]);
    expect(ownSums([ferry, cost("a", -3000, ["a", "b", "c"])], "b")).toMatchObject([{ part: 2000, left: 2000 }]);
  });
  it("goes to the others when someone who had a part in it isn't coming", () => {
    const say = (split: string[], you: string) => othersPay(cost("a", -9000, split), { id: "b", name: "Pat" }, you, (id) => ({ a: "Robin", c: "Lee" })[id]!);
    expect(say(["a", "b", "c"], "a")).toBe("Pat's $30 goes to the others");
    expect([say(["b"], "a"), say(["b"], "c")]).toEqual(["You keep this", "Robin keeps this"]);
  });
  it("is checked like anything else, and never pays for a place", async () => {
    const t = await trip(), all = [t.ids.robin, t.ids.pat], id = await t.house({ booked: true, totalCents: 90000, currency: "CAD" });
    const send = (more: object) => t.robin.call("POST", `${t.T}/costs`, { title: "The ferry", cents: -5000, currency: "CAD", paidBy: t.ids.robin, split: all, ...more });
    expect((await send({ amounts: { [t.ids.pat]: -6000 } })).json.error).toBe("The amounts add up to $60 CAD, which is more than the $50 CAD that came back.");
    expect((await send({ payback: true, split: [t.ids.pat] })).status).toBe(400);
    expect((await send({ stayId: id })).json.costs[0]).toMatchObject({ cents: -5000, stayId: null });
  });
});

describe("people who share money", () => {
  const costs = [cost("a", 9000, ["a", "b", "c"])];
  it("settle up as one", () => {
    const couple = [{ id: "a", purse: null }, { id: "b", purse: "x" }, { id: "c", purse: "x" }];
    expect(settleUp(costs, pursesOf(couple, "a"))).toEqual([{ from: "b", to: "a", cents: 6000, currency: "CAD" }]);
    // For one of the two, it's theirs to pay.
    expect(settleUp(costs, pursesOf(couple, "c"))).toEqual([{ from: "c", to: "a", cents: 6000, currency: "CAD" }]);
    expect(settleUp(costs, pursesOf([{ id: "a", purse: "x" }, { id: "b", purse: "x" }, { id: "c", purse: "x" }], "a"))).toEqual([]);
    expect(sharing(pursesOf(couple, "c"), "c")).toEqual(["c", "b"]);
    expect(sharing(pursesOf(couple, "c"), "a")).toEqual(["a"]);
    // Someone whose other half was taken off is on their own.
    expect(pursesOf([{ id: "b", purse: "x" }], "b")).toEqual({});
  });
  it("can be said by either of them or a planner, and either of them can pay it back once", async () => {
    const t = await trip(), { robin, pat, lee } = t.ids;
    expect((await t.pat.call("PUT", `${t.T}/purse`, { person: robin, with: [lee] })).status).toBe(403);
    await t.pat.ok("PUT", `${t.T}/purse`, { with: [lee] });
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Boat", cents: 9000, currency: "CAD", paidBy: robin, split: [robin, pat, lee] });
    const back = (b: typeof t.pat, from: string) => b.ok("POST", `${t.T}/costs`, { title: "Paid back", cents: 6000, currency: "CAD", paidBy: from, split: [robin], payback: true });
    expect((await back(t.pat, pat)).costs).toHaveLength(2);
    expect((await back(t.lee, lee)).costs).toHaveLength(2);
    const v = await t.view(t.lee);
    expect(settleUp(v.costs, pursesOf(v.people, lee))).toEqual([]);
    await t.robin.ok("PUT", `${t.T}/purse`, { person: lee, with: [] });
    const now = await t.view(t.lee);
    expect(settleUp(now.costs, pursesOf(now.people, lee))).toEqual([{ from: lee, to: pat, cents: 3000, currency: "CAD" }]);
  });
});

describe("paying for a place in parts", () => {
  it("leaves the rest of it planned, split the way the whole price is", async () => {
    const t = await trip(), { robin, pat, lee } = t.ids;
    const id = await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-12", totalCents: 60000, currency: "CAD" });
    await t.lee.ok("PATCH", `${t.T}/people/${lee}`, { arrives: "2027-07-11" });
    const line = async () => plannedLines(await t.view(t.robin)).find((l) => l.id === id);
    const whole = (await line())!;
    expect(whole).toMatchObject({ cents: 60000, paid: 0 });
    await t.robin.ok("POST", `${t.T}/costs`, { title: "The deposit", cents: 15000, currency: "CAD", paidBy: robin, split: [robin, pat, lee], amounts: inParts(whole.parts!, 15000, "CAD"), stayId: id });
    const rest = (await line())!;
    expect(rest).toMatchObject({ cents: 45000, paid: 15000 });
    expect(Object.values(rest.parts!).reduce((a, b) => a + b)).toBe(45000);
    expect(rest.parts![lee] / rest.parts![pat]).toBeCloseTo(whole.parts![lee] / whole.parts![pat], 3);
    await t.robin.ok("POST", `${t.T}/costs`, { title: "The rest", cents: 45000, currency: "CAD", paidBy: pat, split: [robin, pat, lee], stayId: id });
    expect(await line()).toBeUndefined();
    // Without the place, the money was still paid.
    await t.robin.ok("DELETE", `${t.T}/stays/${id}`);
    expect((await t.view(t.robin)).costs.map((c) => c.stayId)).toEqual([null, null]);
    expect((await t.robin.call("POST", `${t.T}/costs`, { title: "More", cents: 100, currency: "CAD", paidBy: robin, split: [pat], stayId: id })).status).toBe(404);
  });
  it("counts as all of it in another currency", () => {
    const stay = { id: "s", totalCents: 500000, currency: "MXN" } as const;
    expect([leftToPay(stay, []), leftToPay(stay, [cost("a", 100000, ["a"], { stayId: "s", currency: "MXN" })]), leftToPay(stay, [cost("a", 38000, ["a"], { stayId: "s" })])]).toEqual([500000, 400000, 0]);
  });
  it("splits an amount to the last cent", () => {
    expect(inParts({ a: 2, b: 2, c: 1 }, 1001, "CAD")).toEqual({ a: 401, b: 400, c: 200 });
    expect(Object.values(inParts({ a: 1, b: 1, c: 1 }, 100000, "JPY"))).toEqual([33400, 33300, 33300]);
    expect(inParts({}, 100, "CAD")).toEqual({});
  });
});

describe("a deposit on something planned", () => {
  it("leaves the rest of it planned, with a signal or without", async () => {
    const t = await trip(), { robin, pat, lee } = t.ids;
    const food = (await t.robin.ok("POST", `${t.T}/planned`, { title: "Food", cents: 10000, each: true, currency: "CAD", split: [] })).planned[0].id;
    const body = { title: "Food", cents: 12000, currency: "CAD", paidBy: robin, split: [robin, pat, lee], planned: food, moreToPay: true };
    const before = await t.view(t.robin), held = withHeld(before, [{ method: "POST", path: "/costs", body: { ...body, id: "aaaaaaaaaaaa" } }]);
    await t.robin.ok("POST", `${t.T}/costs`, body);
    const after = await t.view(t.robin);
    expect(after.planned).toEqual([{ id: food, title: "Food", cents: 18000, each: false, currency: "CAD", split: [] }]);
    expect(held.planned).toEqual(after.planned);
    expect((await t.robin.call("POST", `${t.T}/costs`, { ...body, currency: "USD" })).status).toBe(400);
    await t.robin.ok("POST", `${t.T}/costs`, { ...body, cents: 18000 });
    expect((await t.view(t.robin)).planned).toEqual([]);
  });
});
