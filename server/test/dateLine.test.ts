import { describe, expect, it } from "vitest";
import { type Browser, trip } from "./helpers.ts";
import { airportIn } from "../src/airports.ts";
import { inOrder, notPicked, sameTime } from "../../shared/rules.ts";
import { travelParts } from "../../shared/rides.ts";
import { nextTravel } from "../../shared/taxis.ts";
import { aheadCard, dayAhead } from "../../shared/tomorrow.ts";
import { legs } from "../../shared/travel.ts";
import type { TripView } from "../../shared/types.ts";

// Seoul to Los Angeles lands at an earlier time than it left, on the same day. By the clock alone, the flight after it comes first.
const DAY = "2027-07-17";
const OVER = { kind: "flight", title: "Over the ocean", day: DAY, at: "10:30", until: "05:40", daysLater: 0, from: "Seoul (ICN)", to: "Los Angeles (LAX)" };
const ON = { kind: "flight", title: "On to New York", day: DAY, at: "07:15", until: "15:40", daysLater: 0, from: "Los Angeles (LAX)", to: "New York (JFK)" };
async function flying(...items: object[]) {
  const t = await trip({ maps: { find: async () => null, zone: async () => "Asia/Seoul", drive: async () => 60 } });
  for (const i of items) await t.robin.ok("POST", `${t.T}/items`, i);
  const settled = async (b: Browser): Promise<TripView> => { for (let n = 0; n < 10; n++) { const v = await t.view(b); if (!v.looking) return v; await new Promise((r) => setTimeout(r, 0)); } throw new Error("It never stopped looking"); };
  return { ...t, settled };
}
const titles = (items: { title: string }[]) => items.map((i) => i.title);

describe("a connection after a flight over the date line", () => {
  it("comes after it, whichever was added first", async () => {
    const breakfast = { kind: "eat", title: "Breakfast in Seoul", day: DAY, at: "06:30" }, hop = { ...ON, title: "On to Boston", at: "16:50", until: "18:10", from: "JFK", to: "Boston (BOS)" };
    const t = await flying(hop, ON, OVER, breakfast);
    expect(titles((await t.view(t.pat)).items)).toEqual(["Breakfast in Seoul", "Over the ocean", "On to New York", "On to Boston"]);
  });
  it("stays put when it's from somewhere else, or leaves before the first one lands", async () => {
    const t = await flying(OVER, ON), [over, on] = (await t.view(t.robin)).items;
    expect(titles(inOrder([over, { ...on, from: "San Diego (SAN)" }]))).toEqual(["On to New York", "Over the ocean"]);
    expect(titles(inOrder([over, { ...on, at: "05:00" }]))).toEqual(["On to New York", "Over the ocean"]);
    // Two that connect before the one over the ocean are in the order of the clock already.
    expect(titles(inOrder([{ ...over, from: "JFK", to: "ICN", at: "19:00", until: "22:00", daysLater: 1 }, on]))).toEqual(["On to New York", "Over the ocean"]);
  });
  it("isn't a choice between two flights", async () => {
    const t = await flying(OVER, ON), v = await t.view(t.robin), [over, on] = v.items;
    expect([sameTime(over, on), sameTime(on, over)]).toEqual([false, false]);
    expect(notPicked(v.items, v.people)).toEqual([]);
    // Two ways to get there on one day still are.
    expect(sameTime(over, { ...over, at: "10:30", until: "06:10" })).toBe(true);
  });
  it("leaves the flight from where they are as the one to get ready for, and as their way home", async () => {
    const t = await flying(OVER, ON), v = await t.settled(t.pat), pat = v.people.find((p) => p.id === t.ids.pat)!;
    expect(nextTravel(v.items, pat, DAY, null)!.title).toBe("Over the ocean");
    expect(aheadCard(v, pat, dayAhead(v, pat, { day: "2027-07-16", time: "18:00" })!)).toMatchObject({ title: "Be at the airport by 8:30 AM" });
    expect(legs(v, "home").said).toMatchObject([{ at: "10:30", people: [{}, {}, {}] }]);
    const home = travelParts(v, t.ids.pat).parts.find((p) => p.way === "home")!;
    expect(home.rides.map((r) => [r.item!.title, r.people.length])).toEqual([["Over the ocean", 3], ["On to New York", 3]]);
  });
  it("is when to leave for the first, and says when there's too little time to change planes", async () => {
    const t = await flying(OVER, { ...ON, at: "06:10" });
    await t.house({ title: "Lantern rooms", address: "1 Lantern Road, Seoul", lat: 37.57, lng: 126.98, checkIn: "2027-07-10", checkOut: DAY, booked: true });
    const v = await t.settled(t.robin);
    expect(airportIn("Seoul (ICN)", null)).not.toBeNull();
    expect(v.leaves!.map((l) => [l.to, l.at])).toEqual([["Seoul (ICN)", "07:30"]]);
    expect(v.warnings!.map((w) => w.title)).toEqual(["30 minutes to change planes"]);
    expect(v.unsure).toEqual({});
  });
});
