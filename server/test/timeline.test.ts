import { describe, expect, it } from "vitest";
import { timeline } from "../../shared/timeline.ts";
import { nowIn, tripNow } from "../../shared/dates.ts";
import { trip } from "./helpers.ts";

const item = (title: string, at: string | null, until: string | null = null) => ({ kind: "do" as const, title, at, until, driveMinutes: null, status: "firm" as const });
const out = { checkInFrom: "", checkOutBy: "10:00" };
const into = { checkInFrom: "16:00", checkOutBy: "" };
const read = (rows: ReturnType<typeof timeline<ReturnType<typeof item>, typeof out>>) => rows.map((e) => `${e.kind === "item" ? e.item.title : e.kind}${e.done ? " done" : ""}${e.next ? " next" : ""}`);

describe("a day in time order", () => {
  const items = [item("Drive", "10:30"), item("Lunch", "12:30"), item("Tour", "14:00", "17:00"), item("Shop", null)];

  it("puts checking out and arriving where their times are", () => {
    expect(read(timeline(items, out, into, null))).toEqual(["out", "Drive", "Lunch", "Tour", "in", "Shop"]);
  });
  it("puts them first and last when nobody knows the times", () => {
    const none = { checkInFrom: "", checkOutBy: "" };
    expect(read(timeline(items, none, none, null))).toEqual(["out", "Drive", "Lunch", "Tour", "Shop", "in"]);
  });
  it("marks what's next and what's passed", () => {
    expect(read(timeline(items, out, into, "08:00"))).toEqual(["out next", "Drive", "Lunch", "Tour", "in", "Shop"]);
    expect(read(timeline(items, out, into, "11:45"))).toEqual(["out done", "Drive done", "Lunch next", "Tour", "in", "Shop"]);
    expect(read(timeline(items, out, into, "16:30"))).toEqual(["out done", "Drive done", "Lunch done", "Tour", "in", "Shop"]);
  });
});

describe("the time where the trip is", () => {
  it("can be another day than the phone's", () => {
    const at = new Date("2027-07-11T01:30:00Z");
    expect(nowIn("America/Halifax", at)).toEqual({ day: "2027-07-10", time: "22:30" });
    expect(nowIn("Asia/Tokyo", at)).toEqual({ day: "2027-07-11", time: "10:30" });
  });

  it("is set by a planner, kept when a page doesn't send it, and has to be real", async () => {
    const t = await trip();
    const change = (more: object) => t.robin.call("PATCH", t.T, { title: "The coast", startsOn: "2027-07-10", endsOn: "2027-07-17", ...more });
    expect((await change({ timeZone: "America/Halifax" })).status).toBe(200);
    await change({});
    expect((await t.view(t.pat)).timeZone).toBe("America/Halifax");
    expect((await change({ timeZone: "Mars/Base" })).status).toBe(400);
  });

  it("keeps check-in and check-out times on a place", async () => {
    const t = await trip();
    const id = await t.house({ checkInFrom: "16:00", checkOutBy: "10:00", leaveNote: "Keys on the table" });
    expect(await t.stay(t.pat, id)).toMatchObject({ checkInFrom: "16:00", checkOutBy: "10:00", leaveNote: "Keys on the table" });
    expect((await t.robin.call("PATCH", `${t.T}/stays/${id}`, { checkOutBy: "10am" })).status).toBe(400);
  });
});

describe("a clock that changes partway", () => {
  const [TORONTO, TOKYO] = ["America/Toronto", "Asia/Tokyo"], onTime = { arrives: null };
  const dates = { startsOn: "2027-11-05", endsOn: "2027-11-12" };
  // There and back: leaving on the 5th at 1:20 PM, landing on the 6th at 4:30 PM, and home from the 12th.
  const both = { ...dates, timeZone: TORONTO, timeChanges: [{ from: "2027-11-06", zone: TOKYO }, { from: "2027-11-12", zone: TORONTO }] };
  const now = (t: Parameters<typeof tripNow>[0], at: string, phone: string, person: { arrives: string | null } = onTime) => { const n = tripNow(t, person, new Date(at), phone); return `${n.day} ${n.time}`; };

  it("waits for the flight, though it's already the next day there", () => {
    expect(now(both, "2027-11-05T15:30:00Z", TORONTO)).toBe("2027-11-05 11:30");
    // Landed, so the phone has changed.
    expect(now(both, "2027-11-06T07:30:00Z", TOKYO)).toBe("2027-11-06 16:30");
    // One that doesn't change by itself: once it's the 6th in Toronto too.
    expect(now(both, "2027-11-06T03:59:00Z", TORONTO)).toBe("2027-11-05 23:59");
    expect(now(both, "2027-11-06T04:00:00Z", TORONTO)).toBe("2027-11-06 13:00");
  });
  it("is the same with only the time where they're going", () => {
    const one = { ...dates, timeZone: TOKYO, timeChanges: [] };
    expect(now(one, "2027-11-04T20:00:00Z", TORONTO)).toBe("2027-11-04 16:00");
    expect(now(one, "2027-11-05T15:30:00Z", TORONTO)).toBe("2027-11-05 11:30");
    expect(now(one, "2027-11-06T07:30:00Z", TOKYO)).toBe("2027-11-06 16:30");
    expect(now(one, "2027-11-08T03:00:00Z", TORONTO)).toBe("2027-11-08 12:00");
  });
  it("doesn't go back a day before the flight home", () => {
    // 3 PM in Tokyo with the flight at 5, and just after midnight in Toronto.
    expect(now(both, "2027-11-12T06:00:00Z", TOKYO)).toBe("2027-11-12 15:00");
    expect(now(both, "2027-11-12T20:00:00Z", TORONTO)).toBe("2027-11-12 15:00");
  });
  it("starts the day after someone who comes later gets there", () => {
    const one = { ...dates, timeZone: TOKYO, timeChanges: [] };
    expect(now(one, "2027-11-07T16:00:00Z", TORONTO, { arrives: "2027-11-08" })).toBe("2027-11-07 11:00");
    expect(now(one, "2027-11-07T16:00:00Z", TORONTO)).toBe("2027-11-08 01:00");
    expect(now(one, "2027-11-08T08:00:00Z", TOKYO, { arrives: "2027-11-08" })).toBe("2027-11-08 17:00");
  });
  it("goes by the phone when no zone is set, and by the zone before there are dates", () => {
    expect(now({ ...dates, timeZone: "", timeChanges: [] }, "2027-11-08T03:00:00Z", TORONTO)).toBe("2027-11-07 22:00");
    expect(now({ startsOn: null, timeZone: TOKYO }, "2027-11-08T03:00:00Z", TORONTO)).toBe("2027-11-08 12:00");
  });

  it("is kept in order, and only when it says a day and a real zone", async () => {
    const t = await trip();
    const change = (timeChanges?: object[]) => t.robin.call("PATCH", t.T, { title: "The coast", startsOn: "2027-07-10", endsOn: "2027-07-17", ...(timeChanges ? { timeChanges } : {}) });
    const [a, b] = [{ from: "2027-07-12", zone: "America/Halifax" }, { from: "2027-07-14", zone: "America/St_Johns" }];
    expect((await change([b, a])).status).toBe(200);
    await change();
    expect((await t.view(t.pat)).timeChanges).toEqual([a, b]);
    expect((await change([{ ...a, zone: "" }])).status).toBe(400);
    expect((await change([a, a])).status).toBe(400);
  });
});
