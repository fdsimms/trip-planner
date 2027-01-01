import { describe, expect, it } from "vitest";
import { byText, movedTo } from "../../shared/moving.ts";
import { type Browser, trip } from "./helpers.ts";

// Robin's trip is July 10 to 17.
const LATER = { title: "The coast", startsOn: "2027-07-17", endsOn: "2027-07-23" };
async function planned() {
  const t = await trip(), add = (item: object) => t.robin.ok("POST", `${t.T}/items`, { kind: "do", ...item });
  await add({ title: "Kayaks", day: "2027-07-11", at: "09:00" });
  await add({ title: "Festival", day: "2027-07-12", lastDay: "2027-07-14" });
  await add({ title: "Last swim", day: "2027-07-17" });
  await add({ title: "Ferry", kind: "boat", day: "2027-07-10", at: "08:00", confirmation: "QX7" });
  await add({ title: "An idea" });
  await t.robin.ok("POST", `${t.T}/stops`, { name: "Gull Cove", firstDay: "2027-07-10", lastDay: "2027-07-12" });
  for (const [day, note] of [["2027-07-10", "Travel day"], ["2027-07-17", "Going home"]]) await t.robin.ok("PUT", `${t.T}/days/${day}`, { note });
  for (const [title, day] of [["Buy ice", "2027-07-11"], ["Renew the permit", "2027-06-20"], ["Send pictures", "2027-07-30"]]) await t.robin.ok("POST", `${t.T}/jobs`, { title, day });
  await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { arrives: "2027-07-12", leaves: "2027-07-15" });
  await t.robin.ok("PATCH", t.T, { timeChanges: [{ from: "2027-07-13", zone: "America/Halifax" }] });
  await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17" });
  const read = async (b: Browser = t.robin) => {
    const v = await t.view(b), pat = v.people.find((p) => p.name === "Pat")!;
    return { items: Object.fromEntries(v.items.map((i) => [i.title, i.lastDay ? [i.day, i.lastDay] : i.day])), stops: v.stops!.map((s) => [s.firstDay, s.lastDay]), notes: v.dayNotes, jobs: Object.fromEntries(v.jobs!.map((j) => [j.title, j.day])), pat: [pat.arrives, pat.leaves], clock: v.timeChanges.map((c) => c.from), stay: [v.stays[0]!.checkIn, v.stays[0]!.checkOut] };
  };
  return { ...t, read };
}

describe("moving the plan with the dates", () => {
  it("keeps everything on its day of the trip, and what's booked on the days it's booked for", async () => {
    const t = await planned();
    await t.robin.ok("PATCH", t.T, { ...LATER, movePlan: true });
    expect(await t.read()).toEqual({
      // The trip is a day shorter, so the last day's swim is an idea again. So is the ferry, which is booked for a day that isn't on the trip anymore.
      items: { Kayaks: "2027-07-18", Festival: ["2027-07-19", "2027-07-21"], "Last swim": null, Ferry: null, "An idea": null },
      stops: [["2027-07-17", "2027-07-19"]], notes: { "2027-07-17": "Travel day", "2027-07-24": "Going home" },
      jobs: { "Renew the permit": "2027-06-20", "Buy ice": "2027-07-18", "Send pictures": "2027-07-30" },
      pat: ["2027-07-19", "2027-07-22"], clock: ["2027-07-20"], stay: ["2027-07-10", "2027-07-17"],
    });
  });
  it("leaves it all where it was when they say so, or a page doesn't ask", async () => {
    for (const body of [LATER, { ...LATER, movePlan: false }]) {
      const t = await planned();
      await t.robin.ok("PATCH", t.T, body);
      const now = await t.read();
      expect([now.items.Kayaks, now.items["Last swim"], now.stops, now.jobs["Buy ice"], now.clock]).toEqual([null, "2027-07-17", [["2027-07-10", "2027-07-12"]], "2027-07-11", ["2027-07-13"]]);
    }
  });
  it("moves days that overlap the old ones, earlier and later", async () => {
    for (const [startsOn, endsOn, first, last] of [["2027-07-09", "2027-07-16", "2027-07-09", "2027-07-16"], ["2027-07-11", "2027-07-18", "2027-07-11", "2027-07-18"]]) {
      const t = await planned();
      await t.robin.ok("PATCH", t.T, { startsOn, endsOn, movePlan: true });
      const now = await t.read();
      expect([now.notes, now.items["Last swim"]]).toEqual([{ [first!]: "Travel day", [last!]: "Going home" }, last]);
      // Booked for the 10th, which is still a day of the trip only when it starts earlier.
      expect(now.items.Ferry).toBe(startsOn === "2027-07-09" ? "2027-07-10" : null);
    }
  });
  it("moves it when other dates are picked from the list too", async () => {
    const t = await planned();
    const v = await t.robin.ok("POST", `${t.T}/dates`, { choices: [{ from: "2027-08-10", to: "2027-08-17" }] });
    await t.robin.ok("POST", `${t.T}/dates/${v.dates.choices[0].id}/pick`, { movePlan: true });
    expect((await t.read()).items.Kayaks).toBe("2027-08-11");
  });
  it("has nothing to move when only the last day changes, and is only for planners", async () => {
    const t = await planned(), v = await t.view(t.robin);
    expect(movedTo(v, v.startsOn!)).toBeNull();
    expect(movedTo({ ...v, startsOn: null, endsOn: null }, "2027-07-17")).toBeNull();
    expect((await t.pat.call("PATCH", t.T, { ...LATER, movePlan: true })).status).toBe(403);
    expect([movedTo(v, "2027-07-09")!.by, movedTo(v, "2027-07-17")!.by, byText(-1), byText(7)]).toEqual([-1, 7, "1 day earlier", "7 days later"]);
  });
});
