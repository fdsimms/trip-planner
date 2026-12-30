import { describe, expect, it } from "vitest";
import { settleUp, shares } from "../../shared/costs.ts";
import { trip } from "./helpers.ts";

describe("uneven costs", () => {
  it("takes the typed amounts first and splits the rest, to the cent", () => {
    expect([...shares({ currency: "CAD", cents: 1000, split: ["a", "b", "c", "d"], amounts: { a: 100 } })]).toEqual([["a", 100], ["b", 300], ["c", 300], ["d", 300]]);
    expect([...shares({ currency: "CAD", cents: 100, split: ["c", "b", "a"], amounts: {} }).values()]).toEqual([34, 33, 33]);
  });

  it("saves them, settles by them, and refuses ones that don't add up", async () => {
    const t = await trip();
    const { pat, robin } = t.ids;
    const cost = { title: "Dinner", cents: 9000, currency: "CAD", paidBy: robin, split: [robin, pat] };
    const view = await t.robin.ok("POST", `${t.T}/costs`, { ...cost, amounts: { [pat]: 2000 } });
    expect(settleUp(view.costs, {})).toEqual([{ from: pat, to: robin, cents: 2000, currency: "CAD" }]);

    expect((await t.robin.call("POST", `${t.T}/costs`, { ...cost, amounts: { [pat]: 9100 } })).status).toBe(400);
    expect((await t.robin.call("POST", `${t.T}/costs`, { ...cost, amounts: { [pat]: 100, [robin]: 100 } })).status).toBe(400);

    // A page from before this sends no amounts, and doesn't wipe them.
    const id = view.costs[0].id;
    const kept = await t.robin.ok("PATCH", `${t.T}/costs/${id}`, { ...cost, title: "Supper" });
    expect(kept.costs[0].amounts).toEqual({ [pat]: 2000 });
    const even = await t.robin.ok("PATCH", `${t.T}/costs/${id}`, { ...cost, amounts: {} });
    expect(even.costs[0].amounts).toEqual({});
  });
});
