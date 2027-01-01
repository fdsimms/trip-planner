import { describe, expect, it } from "vitest";
import { endsAfter } from "../../shared/flights.ts";
import { bedOn, landingsOn, leftOut, nightAboard, nowhereToSleep, openNights, sameTime, stayProblems, wokeIn } from "../../shared/rules.ts";
import { timeline } from "../../shared/timeline.ts";
import type { Item } from "../../shared/types.ts";
import { guest, trip } from "./helpers.ts";

const flight = { kind: "flight", title: "Fly out", day: "2027-07-10", at: "22:00", until: "12:00", from: "Halifax", to: "Gull Cove", airline: "Air Canada", flightNumber: "AC 123", daysLater: 1 };

describe("flights", () => {
  it("keeps the flight's details and the day it lands", async () => {
    const s = await trip();
    await s.robin.ok("POST", `${s.T}/items`, flight);
    const [i] = (await s.view(s.pat)).items;
    expect(i).toMatchObject({ from: "Halifax", to: "Gull Cove", airline: "Air Canada", flightNumber: "AC 123", daysLater: 1 });
    expect(landingsOn([i], guest("x"), { day: "2027-07-11" })).toEqual([i]);
    expect(landingsOn([i], guest("x"), { day: "2027-07-10" })).toEqual([]);
    // Arriving on the day it lands still shows it, though they weren't there when it left.
    expect(landingsOn([i], { ...guest("x"), arrives: "2027-07-11" }, { day: "2027-07-11" })).toEqual([i]);
    const calendar = await (await s.robin.raw("GET", `${s.T}/calendar.ics`)).text();
    expect(calendar).toContain("DTEND:20270711T120000");
  });

  it("lets a flight land earlier on the clock the same day", async () => {
    const s = await trip();
    await s.robin.ok("POST", `${s.T}/items`, { ...flight, daysLater: 0 });
    const [i] = (await s.view(s.robin)).items;
    expect(endsAfter(i)).toBe(0);
    expect(sameTime(i, { ...i, kind: "do", at: "23:00", until: null })).toBe(false);
    expect(await (await s.robin.raw("GET", `${s.T}/calendar.ics`)).text()).not.toContain("DTEND:20270710T120000");
  });

  it("takes an earlier clock as the next day when nothing says", async () => {
    const s = await trip();
    const { daysLater: _, ...old } = flight;
    await s.robin.ok("POST", `${s.T}/items`, old);
    expect((await s.view(s.robin)).items[0].daysLater).toBe(1);
  });

  it("refuses flight details on anything else, and drops them when it stops being a flight", async () => {
    const s = await trip();
    expect((await s.robin.call("POST", `${s.T}/items`, { ...flight, kind: "do" })).status).toBe(400);
    await s.robin.ok("POST", `${s.T}/items`, flight);
    const [i] = (await s.view(s.robin)).items;
    await s.robin.ok("PATCH", `${s.T}/items/${i.id}`, { kind: "drive" });
    expect((await s.view(s.robin)).items[0]).toMatchObject({ from: "", to: "", airline: "", flightNumber: "", daysLater: 0 });
  });

  it("checks somebody out before a night on a plane, and not the morning they land", () => {
    const red = { ...flight, id: "red", day: "2027-07-12", at: "23:55", until: "07:50", status: "firm", in: [], out: [], draftDay: null, lastDay: null } as unknown as Item;
    const hotel = { id: "h", booked: true, who: [], checkIn: "2027-07-10", checkOut: "2027-07-13", checkOutBy: "11:00" }, early = { id: "e", booked: true, who: [], checkIn: "2027-07-12", checkOut: "2027-07-15", checkOutBy: "10:00" };
    const t = { items: [red], stays: [hotel] }, kit = guest("kit");
    expect(["2027-07-11", "2027-07-12"].map((d) => bedOn(t, kit, d)?.id)).toEqual(["h", undefined]);
    // The room is theirs until the next day, so they don't have to be out by 11.
    expect(wokeIn(t, kit, "2027-07-12")).toEqual({ ...hotel, checkOutBy: "" });
    expect(wokeIn(t, kit, "2027-07-13")).toBeUndefined();
    expect(wokeIn({ ...t, stays: [{ ...hotel, checkOut: "2027-07-12" }] }, kit, "2027-07-12")!.checkOutBy).toBe("11:00");
    // A room booked for the night of the flight there is arrived at the day they land.
    const there = { ...t, stays: [early] };
    expect(["2027-07-12", "2027-07-13"].map((d) => [wokeIn(there, kit, d)?.id, bedOn(there, kit, d)?.id])).toEqual([[undefined, undefined], [undefined, "e"]]);
    expect(bedOn({ ...t, items: [{ ...red, in: ["lou"] }] }, kit, "2027-07-12")!.id).toBe("h");
  });

  it("needs no bed for a night on board", async () => {
    const s = await trip();
    const house = await s.house({ booked: true, checkIn: "2027-07-11", checkOut: "2027-07-17" });
    expect(openNights(await s.view(s.robin))).toEqual(["2027-07-10"]);
    await s.robin.ok("POST", `${s.T}/items`, flight);
    let v = await s.view(s.robin);
    const [robin, pat, lee] = v.people;
    expect([openNights(v), leftOut(v), nowhereToSleep(v, robin, "2027-07-10")]).toEqual([[], [], false]);
    // Only for who's on it. Once someone says they're on it, nobody else is taken to be.
    await s.pat.ok("PUT", `${s.T}/items/${v.items[0].id}/coming`, { coming: true });
    await s.robin.ok("PATCH", `${s.T}/stays/${house}`, { checkIn: "2027-07-10", who: [robin.id] });
    v = await s.view(s.robin);
    expect([nightAboard(v.items, pat, "2027-07-10"), nightAboard(v.items, lee, "2027-07-10")]).toEqual([true, false]);
    expect(leftOut(v).map((l) => [l.people.map((p) => p.name), l.nights.length])).toEqual([["Pat"], ["Lee"]].map((p, n) => [p, 6 + n]));
    expect(stayProblems(v).map((p) => p.text)).toEqual(expect.arrayContaining(["Nowhere to sleep July 11 to 16: Pat.", "Nowhere to sleep July 10 to 16: Lee."]));
  });

  it("still needs one after landing in the small hours, and not on a day it isn't in the air", () => {
    const i = { ...flight, id: "a", kind: "flight" as const, status: "firm" as const, draftDay: null, lastDay: null, in: [], out: [] } as unknown as Item;
    const aboard = (o: Partial<Item>, night = "2027-07-10") => nightAboard([{ ...i, ...o }], guest("x"), night);
    expect(aboard({ until: "01:30" })).toBe(false);
    expect(aboard({ until: "05:00" })).toBe(true);
    expect(aboard({ until: "01:30", daysLater: 2 })).toBe(true);
    expect(aboard({ until: "01:30", daysLater: 2 }, "2027-07-11")).toBe(false);
    expect(aboard({ daysLater: 0, until: "23:50" })).toBe(false);
    expect(aboard({}, "2027-07-11")).toBe(false);
    expect(aboard({ out: ["x"] })).toBe(false);
    expect(aboard({ status: "skipped" })).toBe(false);
    expect(aboard({ kind: "do" })).toBe(false);
  });

  it("puts landing in its place in the day", () => {
    const item = { kind: "flight" as "flight" | "eat", at: "22:00", until: "12:00", driveMinutes: null, status: "firm" as const, daysLater: 1 };
    const lunch = { ...item, kind: "eat" as const, at: "13:00", until: "", daysLater: 0 };
    expect(timeline([lunch], undefined, undefined, null, [item]).map((e) => e.kind)).toEqual(["land", "item"]);
  });
});

describe("trains, buses and boats", () => {
  it("keep the same details as a flight, and arrive on their own day", async () => {
    for (const kind of ["train", "bus", "boat"]) {
      const s = await trip();
      await s.robin.ok("POST", `${s.T}/items`, { ...flight, kind });
      const [i] = (await s.view(s.pat)).items;
      expect(i).toMatchObject({ kind, from: "Halifax", to: "Gull Cove", daysLater: 1 });
      expect(landingsOn([i], guest("x"), { day: "2027-07-11" })).toEqual([i]);
    }
  });
});
