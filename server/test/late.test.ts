import { describe, expect, it } from "vitest";
import { plannedLines, plannedShare } from "../../shared/costs.ts";
import { openNights, share, stayOn, yourDay } from "../../shared/rules.ts";
import type { TripView } from "../../shared/types.ts";
import { guest, trip } from "./helpers.ts";

const nights = { checkIn: "2027-07-10", checkOut: "2027-07-13", booked: true, shown: true, totalCents: 63000 };
const six = ["a", "b", "c", "d", "e", "f"].map(guest);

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
    expect(yourDay(now.items, me).mine).toEqual([]);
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
