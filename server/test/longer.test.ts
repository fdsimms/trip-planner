import { describe, expect, it } from "vitest";
import { continuingOn, spanText } from "../../shared/rules.ts";
import { headingFor, pickDays } from "../../shared/stops.ts";
import { timeline } from "../../shared/timeline.ts";
import { guest, trip } from "./helpers.ts";

const trek = { title: "Jungle trek", day: "2027-07-10", lastDay: "2027-07-12", at: "09:00" };

describe("things that run several days", () => {
  it("show on each of their days, counted", async () => {
    const s = await trip();
    await s.robin.ok("POST", `${s.T}/items`, trek);
    const [i] = (await s.view(s.pat)).items;
    expect(spanText(i!, "2027-07-10")).toBe("Until Monday, July 12");
    expect(spanText(i!, "2027-07-11")).toBe("Day 2 of 3");
    expect(spanText(i!, "2027-07-12")).toBe("Last day");
    expect(continuingOn([i!], guest("x"), "2027-07-11")).toEqual([i]);
    expect(continuingOn([i!], guest("x"), "2027-07-13")).toEqual([]);
    expect(timeline([], undefined, undefined, "12:00", [], [i!]).map((e) => [e.kind, e.done])).toEqual([["more", false]]);
    expect(await (await s.robin.raw("GET", `${s.T}/calendar.ics`)).text()).toContain("DTEND;VALUE=DATE:20270713");
  });

  it("keep their length when moved by something that doesn't say, and refuse what can't be", async () => {
    const s = await trip();
    await s.robin.ok("POST", `${s.T}/items`, trek);
    const [i] = (await s.view(s.robin)).items;
    await s.robin.ok("PATCH", `${s.T}/items/${i!.id}`, { day: "2027-07-11" });
    expect((await s.view(s.robin)).items[0]!.lastDay).toBe("2027-07-13");
    expect((await s.robin.call("PATCH", `${s.T}/items/${i!.id}`, { lastDay: "2027-07-10" })).status).toBe(400);
    expect((await s.robin.call("POST", `${s.T}/items`, { ...trek, kind: "flight" })).status).toBe(400);
  });
});

describe("day notes and stops", () => {
  it("are written by planners and seen by everyone", async () => {
    const s = await trip();
    expect((await s.pat.call("PUT", `${s.T}/days/2027-07-10`, { note: "Bring cash" })).status).toBe(403);
    expect((await s.pat.call("POST", `${s.T}/stops`, { name: "Town", firstDay: "2027-07-10", lastDay: "2027-07-11" })).status).toBe(403);
    await s.robin.ok("PUT", `${s.T}/days/2027-07-10`, { note: "Bring cash" });
    await s.robin.ok("POST", `${s.T}/stops`, { name: "Town", firstDay: "2027-07-10", lastDay: "2027-07-11" });
    const seen = await s.view(s.pat);
    expect(seen.dayNotes).toEqual({ "2027-07-10": "Bring cash" });
    expect(seen.stops).toMatchObject([{ name: "Town" }]);
    expect((await s.robin.call("POST", `${s.T}/stops`, { name: "Hills", firstDay: "2027-07-11", lastDay: "2027-07-12" })).status).toBe(409);
    await s.robin.ok("PUT", `${s.T}/days/2027-07-10`, { note: "" });
    expect((await s.view(s.pat)).dayNotes).toEqual({});
  });

  it("head the days where the stop changes", () => {
    const stops = [{ id: "a", name: "Town", firstDay: "2027-07-10", lastDay: "2027-07-10" }, { id: "b", name: "Hills", firstDay: "2027-07-12", lastDay: "2027-07-12" }];
    const days = ["2027-07-10", "2027-07-11", "2027-07-12", "2027-07-13"];
    expect(days.map((_, i) => { const h = headingFor(stops, days, i); return h && typeof h !== "string" ? h.name : h; })).toEqual(["Town", "between", "Hills", "after"]);
  });
});

describe("picking a stop's days", () => {
  const others = [{ id: "a", name: "Harbor", firstDay: "2027-07-12", lastDay: "2027-07-13" }];
  it("takes the first day, then the last, and one day twice is both", () => {
    expect(pickDays("", "", "2027-07-10", others)).toEqual({ firstDay: "2027-07-10", lastDay: "" });
    expect(pickDays("2027-07-10", "", "2027-07-11", others)).toEqual({ firstDay: "2027-07-10", lastDay: "2027-07-11" });
    expect(pickDays("2027-07-10", "", "2027-07-10", others)).toEqual({ firstDay: "2027-07-10", lastDay: "2027-07-10" });
  });
  it("starts over on an earlier day, after both are picked, and past another stop", () => {
    expect(pickDays("2027-07-10", "", "2027-07-09", others).lastDay).toBe("");
    expect(pickDays("2027-07-10", "2027-07-11", "2027-07-15", others)).toEqual({ firstDay: "2027-07-15", lastDay: "" });
    expect(pickDays("2027-07-10", "", "2027-07-15", others)).toEqual({ firstDay: "2027-07-15", lastDay: "" });
  });
});
