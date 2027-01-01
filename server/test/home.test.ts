import { describe, expect, it } from "vitest";
import { type Browser, trip } from "./helpers.ts";
import type { Maps } from "../src/drives.ts";
import { aheadCard, askHome, dayAhead, groupMessage } from "../../shared/tomorrow.ts";
import { dayMessage, itemMessage } from "../../shared/sending.ts";
import type { TripView } from "../../shared/types.ts";

const HOME = "12 Maple Lane, Oakville";
const FLY = { kind: "flight", title: "Fly out", day: "2027-07-10", at: "10:40", until: "13:50", from: "Toronto (YYZ)", to: "Halifax (YHZ)" };
const EVE = { day: "2027-07-09", time: "12:00" };
async function flying() {
  const found = { [HOME]: { lat: 43.45, lng: -79.68, zone: "America/Toronto", name: HOME } } as Record<string, NonNullable<Awaited<ReturnType<Maps["find"]>>>>;
  const maps: Maps = { find: async (words) => found[words] ?? null, zone: async () => "America/Toronto", drive: async () => 43 };
  const t = await trip({ maps });
  await t.robin.ok("POST", `${t.T}/items`, FLY);
  const say = (b: Browser, who: string, home: unknown) => b.call("PATCH", `${t.T}/people/${who}`, { home });
  const settled = async (b: Browser): Promise<TripView> => { for (let n = 0; n < 10; n++) { const v = await t.view(b); if (!v.looking) return v; await new Promise((r) => setTimeout(r, 0)); } throw new Error("It never stopped looking"); };
  const eve = (v: TripView) => { const me = v.people.find((p) => p.id === v.me)!, ahead = dayAhead(v, me, EVE)!; return { card: aheadCard(v, me, ahead)!.title, ask: askHome(v, me, ahead), ahead }; };
  return { ...t, say, settled, eve };
}

describe("where somebody sets out from", () => {
  it("says when to leave for their first flight, and is asked for until then", async () => {
    const t = await flying();
    expect(t.eve(await t.settled(t.pat))).toMatchObject({ card: "Be at the airport by 8:40 AM", ask: "add" });
    await t.say(t.pat, t.ids.pat, HOME);
    const v = await t.settled(t.pat);
    // Two hours at the airport, and 45 minutes of driving before that.
    expect(v.leaves).toMatchObject([{ day: "2027-07-10", at: "07:45", minutes: 45, who: [t.ids.pat], home: true }]);
    expect(t.eve(v)).toMatchObject({ card: "Leave by 7:45 AM", ask: null });
    await t.say(t.pat, t.ids.pat, "");
    expect(t.eve(await t.settled(t.pat)).ask).toBe("add");
  });
  it("goes to nobody else, in any way", async () => {
    const t = await flying();
    await t.say(t.pat, t.ids.pat, HOME);
    await t.settled(t.pat);
    for (const b of [t.robin, t.lee]) { const v = await t.settled(b); expect([JSON.stringify(v).includes("Maple"), v.leaves]).toEqual([false, []]); }
    expect(JSON.stringify(t.db.prepare("SELECT * FROM changes").all())).not.toContain("Maple");
    // What's looked up outlives the trip, so the words aren't kept there.
    expect(JSON.stringify(t.db.prepare("SELECT * FROM looked_up").all())).not.toContain("Maple");
    // A planner's own isn't in the text they send to everyone.
    await t.say(t.robin, t.ids.robin, HOME);
    const v = await t.settled(t.robin), { card, ahead } = t.eve(v), said = groupMessage(v, ahead);
    expect([card, said.includes("Maple"), said.includes("7:45"), said.includes("be at the airport in Toronto by 8:40 AM")]).toEqual(["Leave by 7:45 AM", false, false, true]);
    // Nor in what anybody sends about that day or that flight.
    const day = dayMessage(v, ahead.day, ahead.day), one = itemMessage(v, v.items.find((i) => i.kind === "flight")!);
    for (const text of [day, one]) expect([text.includes("Toronto (YYZ)"), /Maple|7:45/.test(text)]).toEqual([true, false]);
  });
  it("is only theirs to say, and goes when they're taken off the trip", async () => {
    const t = await flying();
    expect((await t.say(t.robin, t.ids.pat, HOME)).status).toBe(403);
    await t.say(t.pat, t.ids.pat, HOME);
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Van", cents: 9000, currency: "CAD", paidBy: t.ids.pat, split: [t.ids.pat, t.ids.lee] });
    await t.robin.ok("DELETE", `${t.T}/people/${t.ids.pat}`, { out: [] });
    expect(t.db.prepare("SELECT off_at IS NOT NULL AS off, home FROM people WHERE id = ?").get(t.ids.pat)).toEqual({ off: 1, home: "" });
  });
  it("says so when it can't be found", async () => {
    const t = await flying();
    await t.say(t.pat, t.ids.pat, "Nowhere Road");
    const v = await t.settled(t.pat);
    expect([t.eve(v).ask, v.homeLost]).toEqual(["lost", "We couldn't find “Nowhere Road”. Try the full address, with the town."]);
  });
  it("is only for the first thing they travel on, and not once they've slept somewhere on the trip", async () => {
    const t = await flying();
    await t.robin.ok("POST", `${t.T}/items`, { ...FLY, title: "Fly home", day: "2027-07-17", from: "Halifax (YHZ)", to: "Toronto (YYZ)" });
    await t.say(t.pat, t.ids.pat, HOME);
    expect((await t.settled(t.pat)).leaves!.map((l) => l.day)).toEqual(["2027-07-10"]);
    const s = await flying(), [{ id }] = (await s.view(s.robin)).items;
    await s.say(s.pat, s.ids.pat, HOME);
    await s.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-12" });
    await s.robin.ok("PATCH", `${s.T}/items/${id}`, { day: "2027-07-13" });
    expect((await s.settled(s.pat)).leaves).toEqual([]);
  });
  it("isn't asked for with a ride or a drive there planned, or where drives can't be looked up", async () => {
    const t = await flying();
    await t.robin.ok("POST", `${t.T}/items`, { kind: "drive", title: "Drive to the airport", day: "2027-07-10", at: "07:00" });
    expect(t.eve(await t.settled(t.pat)).ask).toBeNull();
    const plain = await trip();
    await plain.robin.ok("POST", `${plain.T}/items`, FLY);
    const v = await plain.view(plain.pat);
    expect([v.home, t.eve(v).ask]).toEqual([undefined, null]);
  });
});
