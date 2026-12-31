import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { compareCells, partText } from "../../shared/parts.ts";
import { policiesFor, policyDays, refundLines } from "../../shared/refunds.ts";
import { BLANK } from "../src/stays.ts";

const dates = { checkIn: "2027-07-10", checkOut: "2027-07-13" };

describe("refund policies", () => {
  it("counts back from the first night, a day earlier for Airbnb", () => {
    expect(policyDays("airbnb-limited", "2027-07-10")).toEqual({ cancelBy: "2027-06-25", partBy: "2027-07-02", partPercent: 50 });
    expect(policyDays("vrbo-relaxed", "2027-07-10")).toEqual({ cancelBy: "2027-06-26", partBy: "2027-07-03", partPercent: 50 });
    expect(policyDays("airbnb-flexible", "2027-07-10")).toEqual({ cancelBy: "2027-07-08", partBy: null, partPercent: null });
    expect(policyDays("airbnb-firm", null)).toEqual({ cancelBy: null, partBy: null, partPercent: 50 });
  });
  it("offers the policies of the site it's booked on", () => {
    expect(policiesFor("Airbnb")).toHaveLength(4);
    expect(policiesFor("vrbo")).toHaveLength(4);
    expect(policiesFor("Booking.com")).toEqual([]);
  });
  it("says nothing comes back, and marks it", () => {
    const stay = { ...BLANK, cancelPolicy: "none" as const };
    expect(partText("cost", stay, null, null, null, null).flags.map((f) => f.title)).toContain("We can't get our money back");
    expect(compareCells(stay, null, null, null).cancel).toEqual({ text: "No refund", flag: "off" });
  });
  it("says how long before while there's no first night", () => {
    expect(refundLines({ ...BLANK, cancelPolicy: "vrbo-moderate" })[0]).toBe("If we cancel at least 30 days before the first night, we get all of it back.");
  });
});

describe("saving refund terms", () => {
  it("moves a named policy's days with the first night, and asks people to look again", async () => {
    const t = await trip();
    const h = await t.house({ ...dates, cancelPolicy: "airbnb-limited", totalCents: 1000 });
    await t.answer(t.pat, h, "cost");
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { checkIn: "2027-07-11" });
    const s = await t.stay(t.pat, h);
    expect([s.cancelBy, s.partBy]).toEqual(["2027-06-26", "2027-07-03"]);
    expect(s.answers.find((a) => a.part === "cost")!.stale).toBe(true);
  });
  it("keeps a day typed under a named policy by a page that doesn't know about policies", async () => {
    const t = await trip();
    const h = await t.house({ ...dates, cancelPolicy: "airbnb-limited" });
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { cancelBy: "2027-06-01" });
    expect(await t.stay(t.robin, h)).toMatchObject({ cancelPolicy: "custom", cancelBy: "2027-06-01", partBy: null });
  });
  it("reads a day with no policy as typed in, and forgets it for Don't know", async () => {
    const t = await trip();
    const h = await t.house({ cancelBy: "2027-06-01" });
    expect((await t.stay(t.robin, h)).cancelPolicy).toBe("custom");
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { cancelPolicy: "" });
    expect(await t.stay(t.robin, h)).toMatchObject({ cancelPolicy: "", cancelBy: null });
  });
  it("refuses part of it back without saying how much, and a long Airbnb stay", async () => {
    const t = await trip();
    const h = await t.house();
    const patch = (b: object) => t.robin.call("PATCH", `${t.T}/stays/${h}`, b);
    expect((await patch({ cancelPolicy: "custom", partBy: "2027-07-01" })).status).toBe(400);
    expect((await patch({ cancelPolicy: "custom", partBy: "2027-07-01", partPercent: 25 })).status).toBe(200);
    expect((await patch({ cancelPolicy: "airbnb-firm", checkIn: "2027-07-01", checkOut: "2027-07-31" })).status).toBe(400);
  });
});
