import { describe, expect, it } from "vitest";
import { timeline } from "../../shared/timeline.ts";
import { nowIn } from "../../shared/dates.ts";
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
