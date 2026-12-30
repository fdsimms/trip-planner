import { describe, expect, it } from "vitest";
import { likelyCurrency, offeredCurrencies, settleUp, shares } from "../../shared/costs.ts";
import { money } from "../../shared/parts.ts";
import { trip } from "./helpers.ts";

describe("currencies", () => {
  it("offers what the planners picked, and whatever is already in use", async () => {
    const s = await trip();
    expect(offeredCurrencies(await s.view(s.robin))).toEqual(["CAD", "USD"]);
    await s.robin.ok("PATCH", s.T, { currencies: ["THB", "MXN"] });
    await s.robin.ok("POST", `${s.T}/costs`, { title: "Boat", cents: 180000, currency: "EUR", paidBy: s.ids.robin, split: [s.ids.robin, s.ids.pat] });
    const v = await s.view(s.pat);
    expect(offeredCurrencies(v)).toEqual(["MXN", "THB", "EUR"]);
    expect(settleUp(v.costs, {})).toEqual([{ from: s.ids.pat, to: s.ids.robin, cents: 90000, currency: "EUR" }]);
  });

  it("is a planner's to pick, and never nothing", async () => {
    const s = await trip();
    expect((await s.pat.call("PATCH", s.T, { currencies: ["THB"] })).status).toBe(403);
    expect((await s.robin.call("PATCH", s.T, { currencies: [] })).status).toBe(400);
    expect((await s.robin.call("PATCH", s.T, { currencies: ["XXX"] })).status).toBe(400);
  });

  it("has nothing smaller than a yen", async () => {
    const s = await trip();
    const cost = { title: "Ramen", currency: "JPY", paidBy: s.ids.robin, split: [s.ids.robin, s.ids.pat, s.ids.lee] };
    expect((await s.robin.call("POST", `${s.T}/costs`, { ...cost, cents: 100050 })).status).toBe(400);
    expect((await s.robin.call("POST", `${s.T}/planned`, { title: "Trains", cents: 50, currency: "JPY", split: [] })).status).toBe(400);
    expect([...shares({ cents: 100000, split: ["a", "b", "c"], amounts: {}, currency: "JPY" }).values()]).toEqual([33400, 33300, 33300]);
    expect(money(100000, "JPY")).toBe("1,000 JPY");
  });

  it("has nothing smaller than a dong, and room for a house that costs tens of millions of them", async () => {
    const s = await trip();
    const cost = { title: "The house", currency: "VND", paidBy: s.ids.robin, split: [s.ids.robin, s.ids.pat] };
    expect((await s.robin.call("POST", `${s.T}/costs`, { ...cost, cents: 150 })).status).toBe(400);
    await s.robin.ok("POST", `${s.T}/costs`, { ...cost, cents: 4_500_000_000 });
    expect(money(4_500_000_000, "VND")).toBe("45,000,000 VND");
    expect(likelyCurrency(await s.view(s.robin))).toBe("VND");
  });

  it("starts a new amount in what the last one was in", async () => {
    const s = await trip();
    expect(likelyCurrency(await s.view(s.robin))).toBe("CAD");
    await s.house({ totalCents: 90000, currency: "AUD" });
    expect(likelyCurrency(await s.view(s.robin))).toBe("AUD");
  });

  it("only gives dollars the dollar sign", () => {
    expect(money(4000, "CAD")).toBe("$40 CAD");
    expect(money(180000, "THB")).toBe("1,800 THB");
  });
});
