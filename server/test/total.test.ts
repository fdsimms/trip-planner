import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { ratesFrom } from "../src/lookups.ts";
import type { Rates } from "../../shared/rates.ts";
import { eachIn, rateText, shownIn, totalIn } from "../../shared/total.ts";
import type { Cost, TripView } from "../../shared/types.ts";

const RATES: Rates = { day: "2027-05-12", per: { USD: 1, EUR: 0.9, CAD: 1.4, VND: 25_400, JPY: 150 } };
const person = (id: string) => ({ id, name: id, arrives: null, leaves: null, purse: null });
const cost = (cents: number, currency: Cost["currency"], paidBy: string, split: string[], more: Partial<Cost> = {}): Cost => ({ id: `${cents}${currency}`, title: "Dinner", cents, currency, paidBy, split, amounts: {}, payback: false, day: null, ...more }) as unknown as Cost;
const money = (costs: Cost[], planned: { cents: number; currency: Cost["currency"]; split: string[] }[] = []) =>
  ({ stays: [], people: [person("a"), person("b"), person("c")], costs, planned: planned.map((p, i) => ({ id: String(i), title: "Boat", each: null, by: "a", ...p })) }) as unknown as TripView;

describe("the total in one currency", () => {
  const t = money([cost(66_000, "USD", "a", ["a", "b"]), cost(10_680, "EUR", "b", ["a", "b"]), cost(5000, "USD", "b", ["a"], { payback: true })], [{ cents: 9000, currency: "EUR", split: ["a", "b", "c"] }]);

  it("adds up what's rounded, and leaves out what people paid each other back", () => {
    const total = totalIn(t, ["a"], "USD", RATES)!;
    expect(total.paid).toEqual([{ currency: "USD", cents: 33_000, about: 33_000 }, { currency: "EUR", cents: 5340, about: 5900 }]);
    expect(total.planned).toEqual([{ currency: "EUR", cents: 3000, about: 3300 }]);
    expect([total.soFar, total.toCome, total.everyone, total.exact]).toEqual([38_900, 3300, 66_000 + 21_900, false]);
    expect(total.soFar + total.toCome).toBe(42_200);
  });
  it("counts whoever shares their money together", () => {
    expect(totalIn(t, ["a", "b"], "USD", RATES)!.paid).toEqual([{ currency: "USD", cents: 66_000, about: 66_000 }, { currency: "EUR", cents: 10_680, about: 11_900 }]);
  });
  it("is the exact amount when there's one currency and nothing planned, with no rates needed", () => {
    const one = money([cost(5050, "EUR", "a", ["a", "b"])]);
    expect(totalIn(one, ["a"], "EUR", null)).toMatchObject({ soFar: 2525, everyone: 5050, exact: true });
    expect(totalIn(one, ["a"], "USD", null)).toBeNull();
    expect(totalIn(one, ["a"], "USD", { day: "2027-05-12", per: { USD: 1 } })).toBeNull();
  });
  it("adds up each currency by itself when there are no rates", () => {
    expect(totalIn(t, ["a"], "USD", null)).toBeNull();
    expect(eachIn(t, ["a"])).toEqual([{ currency: "USD", cents: 33_000 }, { currency: "EUR", cents: 5340 + 3000 }]);
  });
  it("is in what they picked, or something that's on the trip", () => {
    expect(shownIn(t, null)).toBe("USD");
    // Their own comes before what the trip is in, and what they picked before both.
    expect(shownIn(t, "GBP")).toBe("GBP");
    expect(shownIn({ ...t, shownIn: "THB" }, "GBP")).toBe("THB");
    expect(shownIn({ ...t, shownIn: "THB" }, null)).toBe("THB");
    expect(shownIn({ ...money([]), currencies: ["JPY"] }, null)).toBe("JPY");
  });
  it("says a rate the way round that makes sense", () => {
    expect([rateText("EUR", "USD", RATES), rateText("VND", "USD", RATES), rateText("USD", "JPY", RATES), rateText("CAD", "EUR", RATES)]).toEqual(["1 EUR is about $1.11 USD", "$1 USD is about 25,400 VND", "$1 USD is about 150 JPY", "$1 CAD is about 0.64 EUR"]);
  });
});

describe("exchange rates", () => {
  const answer = [{ date: "2027-05-11", base: "USD", quote: "EUR", rate: 0.9 }, { date: "2027-05-12", base: "USD", quote: "CAD", rate: 1.4 }, { date: "2027-05-12", base: "USD", quote: "XXX", rate: 3 }, { date: "2027-05-12", quote: "JPY", rate: "150" }];

  it("reads Frankfurter's answer, and nothing the app doesn't have", () => {
    expect(ratesFrom(answer)).toEqual({ day: "2027-05-12", per: { USD: 1, EUR: 0.9, CAD: 1.4 } });
    expect(() => ratesFrom({ message: "not found" })).toThrow();
  });
  it("asks twice a day at most, and uses the last ones while it can't be reached", async () => {
    let asked = 0, down = false;
    const t = await trip({ rates: async () => { asked++; if (down) throw new Error("down"); return RATES; } });
    const get = async () => (await t.pat.ok("GET", "/rates")).rates, later = (minutes: number) => { t.clock.now = new Date(t.clock.now.getTime() + minutes * 60_000); };
    expect([await get(), await get(), asked]).toEqual([RATES, RATES, 1]);
    later(13 * 60);
    down = true;
    const error = console.error;
    console.error = () => {};
    expect([await get(), await get(), asked]).toEqual([RATES, RATES, 2]);
    console.error = error;
    later(6);
    down = false;
    expect([await get(), asked]).toEqual([RATES, 3]);
  });
  it("has none when it isn't set up", async () => { const t = await trip(); expect(await t.pat.ok("GET", "/rates")).toEqual({ rates: null }); });
});

it("shows everyone the currency they picked, and nobody else", async () => {
  const t = await trip();
  await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { shownIn: "EUR" });
  expect([(await t.view(t.pat)).shownIn, (await t.view(t.robin)).shownIn]).toEqual(["EUR", null]);
  expect(JSON.stringify((await t.view(t.robin)).people)).not.toContain("shown");
  expect((await t.robin.call("PATCH", `${t.T}/people/${t.ids.pat}`, { shownIn: "USD" })).status).toBe(403);
  expect((await t.pat.call("PATCH", `${t.T}/people/${t.ids.pat}`, { shownIn: "ABC" })).status).toBe(400);
});
