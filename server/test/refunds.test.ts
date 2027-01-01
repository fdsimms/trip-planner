import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { compareCells } from "../../shared/parts.ts";
import { comesBack, policiesFor, policyDays, refundRows } from "../../shared/refunds.ts";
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
    expect(refundRows(stay, "2027-03-01")).toEqual([{ label: "Refund", value: "None", is: "off" }]);
    expect(compareCells(stay, null, null, null, null).cancel).toEqual({ text: "No refund", flag: "off" });
  });
  it("says how long before while there's no first night", () => {
    expect(refundRows({ ...BLANK, cancelPolicy: "vrbo-moderate" }, "2027-03-01")[0]).toEqual({ label: "Full refund until", value: "30 days before the first night" });
    expect(refundRows({ ...BLANK, cancelPolicy: "airbnb-flexible" }, "2027-03-01")[0].value).toBe("A day before the first night");
  });
  it("only says the days there still are", () => {
    const stay = { ...BLANK, cancelPolicy: "custom" as const, cancelBy: "2027-05-07", partBy: "2027-05-10", partPercent: 50 }, on = (today: string) => refundRows(stay, today).map((r) => [r.label, r.value]);
    expect(on("2027-05-07")).toEqual([["Full refund until", "May 7"], ["Half back until", "May 10"]]);
    expect(on("2027-05-08")).toEqual([["Half back until", "May 10"]]);
    expect(on("2027-05-11")).toEqual([["Refund", "None now"]]);
    expect(refundRows({ ...BLANK, checkIn: "2027-07-10", cancelPolicy: "airbnb-flexible", ...policyDays("airbnb-flexible", "2027-07-10") }, "2027-03-01").map((r) => r.label)).toEqual(["Full refund until", "Refund after that", "Fees"]);
  });
  it("knows whether cancelling would still get anything back", () => {
    const on = (over: object, today = "2027-05-08") => comesBack({ ...BLANK, ...over }, today);
    expect([on({ cancelPolicy: "custom", cancelBy: "2027-05-08" }), on({ cancelPolicy: "custom", cancelBy: "2027-05-07" }), on({ cancelPolicy: "custom", cancelBy: "2027-05-07", partBy: "2027-05-09", partPercent: 50 }), on({ cancelPolicy: "none" })]).toEqual([true, false, true, false]);
    // While nobody knows, it might. And some policies always give back all but a night.
    expect([on({}), on({ cancelPolicy: "airbnb-flexible", cancelBy: "2027-05-01" })]).toEqual([true, true]);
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
