import { expect, it } from "vitest";
import { balances, settleUp } from "../../shared/costs.ts";
import { spotIn } from "../../shared/maps.ts";
import { addDays, dayText, isDay, rangeText, weekdayText } from "../../shared/dates.ts";
import type { Cost } from "../../shared/types.ts";
import { trip } from "./helpers.ts";

const cost = (paidBy: string, cents: number, split: string[], over: Partial<Cost> = {}): Cost => ({ id: "", title: "", cents, currency: "CAD", paidBy, split, amounts: {}, payback: false, addedBy: null, ...over });

it("splits to the cent and always adds up to zero", () => {
  const b = balances([cost("a", 1000, ["a", "b", "c"]), cost("b", 1, ["a", "b", "c"])], "CAD");
  expect([...b.values()].reduce((x, y) => x + y, 0)).toBe(0);
  expect(b.get("a")).toBe(1000 - 334 - 1);
});
it("settles in few payments, and paying back settles it", () => {
  const costs = [cost("a", 9000, ["a", "b", "c"]), cost("b", 3000, ["a", "b", "c"])];
  expect(settleUp(costs)).toEqual([{ from: "c", to: "a", cents: 4000, currency: "CAD" }, { from: "b", to: "a", cents: 1000, currency: "CAD" }]);
  expect(settleUp([...costs, cost("c", 4000, ["a"], { payback: true }), cost("b", 1000, ["a"], { payback: true })])).toEqual([]);
});
it("never asks anyone for a few cents", () => {
  expect(settleUp([cost("a", 100, ["a", "b", "c"]), cost("b", 33, ["a"], { payback: true }), cost("c", 33, ["a"], { payback: true })])).toEqual([]);
});
it("keeps Canadian and US dollars apart", () => {
  expect(settleUp([cost("a", 100, ["b"]), cost("b", 100, ["a"], { currency: "USD" })])).toEqual([{ from: "b", to: "a", cents: 100, currency: "CAD" }, { from: "a", to: "b", cents: 100, currency: "USD" }]);
});
it("won't take someone off a trip while they're part of a cost", async () => {
  const t = await trip();
  await t.lee.ok("POST", `${t.T}/costs`, { title: "Gas", cents: 6000, currency: "CAD", paidBy: t.ids.lee, split: [t.ids.lee, t.ids.pat] });
  const r = await t.robin.call("DELETE", `${t.T}/people/${t.ids.pat}`);
  expect([r.status, r.json.error]).toEqual([409, "Pat is part of a cost. Change or delete that first, so nobody's share is lost."]);
  const id = (await t.view(t.pat)).costs[0].id;
  expect((await t.pat.call("DELETE", `${t.T}/costs/${id}`)).status).toBe(403);
  await t.lee.ok("DELETE", `${t.T}/costs/${id}`);
  expect((await t.robin.call("DELETE", `${t.T}/people/${t.ids.pat}`)).status).toBe(200);
});
it("finds the spot in what's pasted from Google Maps", () => {
  expect(spotIn("51.3609, -55.5759")).toEqual({ lat: 51.3609, lng: -55.5759 });
  expect(spotIn("https://www.google.com/maps/place/X/@51.1,-55.1,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d51.3609!4d-55.5759!16s")).toEqual({ lat: 51.3609, lng: -55.5759 });
  expect(spotIn("https://www.google.com/maps/@51.1,-55.1,3a,75y")).toEqual({ lat: 51.1, lng: -55.1 });
  expect(spotIn("https://maps.google.com/?q=51.1,-55.1")).toEqual({ lat: 51.1, lng: -55.1 });
  for (const no of ["https://maps.app.goo.gl/abc", "12 Harbour Road", "99.5, 10.5"]) expect(spotIn(no)).toBeNull();
  // As Google Maps writes it when a pin is opened.
  expect(spotIn(`51°21'24.1"N 55°33'50.5"W`)).toEqual({ lat: 51.356694, lng: -55.564028 });
});
it("keeps days as days", () => {
  expect(addDays("2027-03-13", 2)).toBe("2027-03-15");
  expect([isDay("2027-02-29"), isDay("2028-02-29")]).toEqual([false, true]);
  expect(weekdayText("2027-07-10")).toBe("Saturday, July 10");
  expect([rangeText("2027-07-10", "2027-07-17"), rangeText("2027-07-30", "2027-08-02"), dayText("2027-06-01")]).toEqual(["July 10 to 17", "July 30 to August 2", "June 1"]);
});
it("makes a calendar file phones can read", async () => {
  const t = await trip();
  await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-13", address: "12 Harbour Road; back door" });
  await t.robin.ok("POST", `${t.T}/items`, { title: "Boat, then supper", day: "2027-07-11", at: "22:00", until: "01:00", note: "é".repeat(80) });
  const ics = await (await t.pat.raw("GET", `${t.T}/calendar.ics`)).text();
  expect(ics).toContain("DTSTART;VALUE=DATE:20270710\r\nDTEND;VALUE=DATE:20270713");
  expect(ics).toContain("LOCATION:12 Harbour Road\\; back door");
  expect(ics).toContain("DTSTART:20270711T220000\r\nDTEND:20270712T010000\r\nSUMMARY:Boat\\, then supper");
  for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
});
