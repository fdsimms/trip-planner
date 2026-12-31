import { describe, expect, it } from "vitest";
import { timeline } from "../../shared/timeline.ts";
import { goneBefore } from "../../shared/leaving.ts";
import { nowIn, tripNow, whenText } from "../../shared/dates.ts";
import type { Item } from "../../shared/types.ts";
import { trip } from "./helpers.ts";

const item = (title: string, at: string | null, until: string | null = null) => ({ kind: "do" as const, title, at, until, driveMinutes: null, status: "firm" as const });
const out = { checkInFrom: "", checkOutBy: "10:00" };
const into = { checkInFrom: "16:00", checkOutBy: "" };
const read = (rows: ReturnType<typeof timeline<ReturnType<typeof item>, typeof out>>) => rows.map((e) => `${e.kind === "item" ? e.item.title : e.kind}${e.done ? " done" : ""}${e.next ? " next" : ""}`);

describe("when to leave, in a day", () => {
  const leave = (at: string, stayId: string | null = "camp") => ({ itemId: "fly", day: "2027-07-17", at, to: "Las Vegas (LAS)", from: "Camp", stayId, minutes: 160, point: "", who: ["pat"] });
  const fly = { ...item("Fly", "04:05"), id: "fly", kind: "flight" as const };
  const of = (l: ReturnType<typeof leave>, now: string | null = null) => timeline([fly], out, undefined, now, [], [], [], [l]).map((e) => `${e.kind}${e.done ? " done" : ""}${e.next ? " next" : ""}`);
  it("comes after checking out and before what it's for", () => {
    expect(of(leave("00:15"))).toEqual(["out", "leave", "item"]);
    // An hour ahead where they're leaving from, so the clock there says later than the flight's.
    expect(of(leave("04:30"))).toEqual(["out", "leave", "item"]);
  });
  it("takes checking out along with it, since they're gone by then", () => {
    expect(of(leave("00:15"), "00:05")).toEqual(["out next", "leave", "item"]);
    expect(of(leave("00:15"), "03:00")).toEqual(["out done", "leave done", "item next"]);
    expect(goneBefore([leave("00:15")], "10:00")).toBe("00:15");
    expect(goneBefore([leave("11:00")], "10:00")).toBeUndefined();
    expect(goneBefore([leave("00:15", null)], "10:00")).toBeUndefined();
  });
});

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

  const of = (kind: Item["kind"], title: string, at: string | null, status: Item["status"] = "firm") => ({ ...item(title, at), kind, status });
  const day = (items: (Omit<ReturnType<typeof item>, "kind" | "status"> & Pick<Item, "kind" | "status">)[], a?: typeof out, b?: typeof out, ways: { way: "there" | "home"; at: string | null }[] = [], now: string | null = null, landing: typeof items = []) =>
    timeline(items, a, b, now, landing, [], ways).map((e) => `${e.kind === "item" ? e.item.title : e.kind === "way" ? e.own.way : e.kind}${e.next ? " next" : ""}`);
  const [anyOut, late] = [{ checkInFrom: "", checkOutBy: "" }, { checkInFrom: "15:00", checkOutBy: "" }];

  it("arrives at the next place after checking out and driving there", () => {
    // The first place has no time to be out by.
    expect(day([of("drive", "Drive", "14:00")], anyOut, late, [], "08:00")).toEqual(["out", "Drive next", "in"]);
    expect(day([of("drive", "Drive", null)], anyOut, late)).toEqual(["out", "Drive", "in"]);
    expect(day([], anyOut, late)).toEqual(["out", "in"]);
    // The room is ready before they are.
    expect(day([of("eat", "Lunch", "12:00"), of("drive", "Drive", "16:00"), of("eat", "Dinner", "19:00")], out, late)).toEqual(["out", "Lunch", "Drive", "in", "Dinner"]);
    // A drive in the evening isn't what got them there.
    expect(day([of("drive", "Drive", "11:00"), of("drive", "Drive to dinner", "18:00")], out, late)).toEqual(["out", "Drive", "in", "Drive to dinner"]);
    expect(day([of("drive", "Drive", "16:00", "skipped")], out, late)).toEqual(["out", "in", "Drive"]);
  });
  it("arrives after the flight or bus that gets them there", () => {
    expect(day([of("flight", "Fly", "17:00")], undefined, late)).toEqual(["Fly", "in"]);
    expect(day([of("do", "Walk", "10:00")], undefined, late, [], null, [{ ...of("flight", "Red-eye", "22:00"), until: "16:30" }])).toEqual(["Walk", "land", "in"]);
    // Without moving, a drive may be anywhere.
    expect(day([of("drive", "Drive to the beach", "17:00")], undefined, late)).toEqual(["in", "Drive to the beach"]);
  });
  it("checks out before leaving, though there's time to spare", () => {
    expect(day([of("drive", "Drive", "10:00")], out, late)).toEqual(["out", "Drive", "in"]);
    expect(day([of("drive", "Drive", "09:00")], out, late)).toEqual(["out", "Drive", "in"]);
    expect(day([of("flight", "Fly home", "09:00")], out)).toEqual(["out", "Fly home"]);
    expect(day([of("drive", "Drive to the boat", "08:00"), of("drive", "Drive", "11:00")], out, late)).toEqual(["Drive to the boat", "out", "Drive", "in"]);
    expect(day([of("eat", "Breakfast", "08:00")], out)).toEqual(["Breakfast", "out"]);
  });
  it("has their own way there and home in it", () => {
    expect(day([of("eat", "Dinner", "19:00")], undefined, late, [{ way: "there", at: "16:30" }], "12:00")).toEqual(["there next", "in", "Dinner"]);
    expect(day([of("eat", "Dinner", "19:00")], undefined, late, [{ way: "there", at: null }])).toEqual(["there", "in", "Dinner"]);
    expect(day([of("eat", "Breakfast", "08:00")], out, undefined, [{ way: "home", at: "09:15" }])).toEqual(["Breakfast", "out", "home"]);
    expect(day([of("eat", "Lunch", "12:00"), of("do", "Shop", null)], out, undefined, [{ way: "home", at: null }])).toEqual(["out", "Lunch", "Shop", "home"]);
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

describe("when something was", () => {
  it("is said in the words for today, yesterday or a day before", () => {
    const now = new Date(2027, 6, 14, 8, 30), was = (...d: [number, number, number, number]) => whenText(new Date(2027, ...d), now);
    expect(was(6, 14, 0, 5)).toBe("today at 12:05 AM");
    expect(was(6, 13, 21, 40)).toBe("yesterday at 9:40 PM");
    expect(was(6, 12, 12, 0)).toBe("on July 12 at 12:00 PM");
    expect(whenText(new Date(2027, 5, 30, 9, 0), new Date(2027, 6, 1, 9, 0))).toBe("yesterday at 9:00 AM");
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
