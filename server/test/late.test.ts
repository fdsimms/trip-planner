import { describe, expect, it } from "vitest";
import { plannedLines, plannedShare } from "../../shared/costs.ts";
import { awayFor, nightNow, noBedFrom, openNights, share, stayOn, yourDay } from "../../shared/rules.ts";
import type { TripView } from "../../shared/types.ts";
import { guest, trip } from "./helpers.ts";

const nights = { checkIn: "2027-07-10", checkOut: "2027-07-13", booked: true, shown: true, totalCents: 63000 };
const six = ["a", "b", "c", "d", "e", "f"].map(guest);

describe("tonight", () => {
  const [me] = six;
  const [house, cabin] = [{ ...nights, who: [] }, { ...nights, who: [], checkIn: "2027-07-13", checkOut: "2027-07-15" }];

  it("is still the night before until 4 AM", () => {
    const on = { startsOn: "2027-07-10", endsOn: "2027-07-17", stays: [house, cabin], items: [] };
    const at = (time: string, who: Parameters<typeof nightNow>[1] = me, day = "2027-07-13", trip = on) => nightNow(trip, who, { day, time });
    expect([at("00:30"), at("03:59"), at("04:00"), at("22:00")]).toEqual(["2027-07-12", "2027-07-12", "2027-07-13", "2027-07-13"]);
    // The same with nothing booked for it, but not on the trip's first day, or somebody's.
    expect(at("00:30", me, "2027-07-13", { ...on, stays: [cabin] })).toBe("2027-07-12");
    expect(at("00:30", me, "2027-07-10")).toBe("2027-07-10");
    expect(at("00:30", { ...me, arrives: "2027-07-13" })).toBe("2027-07-13");
  });
  it("says which nights somebody has nowhere to sleep", () => {
    const on = { startsOn: "2027-07-10", endsOn: "2027-07-17", stays: [house, cabin], items: [] };
    expect(noBedFrom(on, me, "2027-07-11")).toEqual(["2027-07-15", "2027-07-16"]);
    expect(noBedFrom({ ...on, stays: [{ ...house, booked: false }, cabin] }, me, "2027-07-12")).toEqual(["2027-07-12", "2027-07-15", "2027-07-16"]);
    expect(noBedFrom(on, { ...me, leaves: "2027-07-16" }, "2027-07-11")).toEqual(["2027-07-15"]);
  });
});

describe("arriving late and leaving early", () => {
  it("splits a price night by night among whoever is there", () => {
    const people = six.map((p) => (p.id === "a" ? { ...p, arrives: "2027-07-11" } : p));
    const stay = { who: [], ...nights };
    expect(share(stay, people, "a")).toEqual({ cents: 7000, nights: 2, of: 3, uneven: true });
    expect(share(stay, people, "b")).toEqual({ cents: 11200, nights: 3, of: 3, uneven: true });
    expect(share(stay, six, "a")).toEqual({ cents: 10500, nights: 3, of: 3, uneven: false });
    // Gone before the first night: they don't stay there, and pay nothing toward it.
    const gone = six.map((p) => (p.id === "a" ? { ...p, leaves: "2027-07-10" } : p));
    expect(share(stay, gone, "b")).toEqual({ cents: 12600, nights: 3, of: 3, uneven: false });
  });

  it("splits a house's planned price the same way", async () => {
    const t = await trip();
    const { robin, pat } = t.ids;
    await t.house(nights);
    await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { arrives: "2027-07-11" });
    const lines = plannedLines(await t.robin.ok("GET", t.T));
    // Three people, 210 a night: two on the first night, three on the others.
    expect(plannedShare(lines, pat)).toEqual([{ currency: "CAD", cents: 14000 }]);
    expect(plannedShare(lines, robin)).toEqual([{ currency: "CAD", cents: 24500 }]);
  });

  it("follows someone's own days", async () => {
    const t = await trip();
    const { pat, lee } = t.ids;
    const view = async (): Promise<TripView> => t.robin.ok("GET", t.T);
    const person = async (id: string) => (await view()).people.find((p) => p.id === id)!;
    const house = await t.house(nights);
    await t.answer(t.pat, house, "cost");
    await t.robin.ok("POST", `${t.T}/items`, { title: "Boat", day: "2027-07-10", at: "10:00" });

    await t.pat.ok("PATCH", `${t.T}/people/${pat}`, { arrives: "2027-07-11", leaves: "2027-07-17" });
    let now = await view();
    const me = await person(pat);
    // The last day is the trip's last day, so it isn't stored.
    expect([me.arrives, me.leaves]).toEqual(["2027-07-11", null]);
    expect(stayOn(now.stays, "2027-07-10", me)).toBeUndefined();
    expect(yourDay(now.items, me, now.people).mine).toEqual([]);
    // Their price changed, so their yes to the old one doesn't count.
    expect(now.stays[0].answers[0].stale).toBe(true);
    const ics = await (await t.pat.raw("GET", `${t.T}/calendar.ics`)).text();
    expect(ics).not.toContain("Boat");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270711");

    // A night someone isn't there doesn't need a bed for them.
    await t.robin.ok("PATCH", `${t.T}/people/${lee}`, { leaves: "2027-07-13" });
    now = await view();
    expect(openNights(now)).toContain("2027-07-13");
    for (const p of now.people) await t.robin.ok("PATCH", `${t.T}/people/${p.id}`, { leaves: "2027-07-13" });
    expect(openNights(await view())).toEqual([]);
  });

  it("only takes days of the trip, from that person or a planner", async () => {
    const t = await trip();
    const { pat, lee } = t.ids;
    const set = (id: string, b: object) => t.pat.call("PATCH", `${t.T}/people/${id}`, b);
    expect((await set(lee, { arrives: "2027-07-11" })).status).toBe(403);
    expect((await set(pat, { arrives: "2027-07-09" })).status).toBe(400);
    expect((await set(pat, { arrives: "2027-07-14", leaves: "2027-07-12" })).status).toBe(400);
    expect((await set(pat, { arrives: "2027-07-12", leaves: "2027-07-14" })).status).toBe(200);
    // New dates for the trip drop a day that isn't part of it anymore.
    await t.robin.ok("PATCH", t.T, { title: "The coast", startsOn: "2027-07-13", endsOn: "2027-07-20" });
    const p = (await t.robin.ok("GET", t.T)).people.find((x: { id: string }) => x.id === pat);
    expect([p.arrives, p.leaves]).toEqual([null, "2027-07-14"]);
  });
});

describe("something on a day someone isn't there", () => {
  it("is theirs once they say they're in, and says why until then", async () => {
    const t = await trip();
    const { pat } = t.ids;
    await t.robin.ok("POST", `${t.T}/items`, { title: "Drive around", day: "2027-07-10" });
    await t.pat.ok("PATCH", `${t.T}/people/${pat}`, { arrives: "2027-07-11" });
    const read = async () => {
      const v: TripView = await t.robin.ok("GET", t.T);
      const me = v.people.find((p) => p.id === pat)!;
      return { why: awayFor(me, v.items[0]), mine: yourDay(v.items, me, v.people).mine.length, id: v.items[0].id };
    };
    const before = await read();
    expect([before.why, before.mine]).toEqual(["before", 0]);
    await t.pat.ok("PUT", `${t.T}/items/${before.id}/coming`, { coming: true });
    const after = await read();
    expect([after.why, after.mine]).toEqual([null, 1]);
  });
});
