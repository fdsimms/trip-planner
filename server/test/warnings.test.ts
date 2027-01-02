import { describe, expect, it } from "vitest";
import { type Browser, device, fakePush, trip } from "./helpers.ts";
import { airportIn } from "../src/airports.ts";
import { looker, type Maps, minutesIn, placeIn } from "../src/drives.ts";
import { teller } from "../src/notify.ts";
import type { Sender } from "../src/push.ts";
import { momentIn } from "../../shared/dates.ts";
import { leaveTitle, leavingTonight, longText } from "../../shared/leaving.ts";
import type { Spot } from "../../shared/places.ts";
import type { Place } from "../../shared/warnings.ts";
import type { TripView } from "../../shared/types.ts";

// A made-up trip in Utah, an hour ahead of Las Vegas in summer.
const PLACES: Record<string, Place> = {
  "Campground Road, Springdale": { lat: 37.2, lng: -112.99, zone: "America/Denver", name: "Campground Road" },
  "River Road, Moab": { lat: 38.6, lng: -109.58, zone: "America/Denver", name: "River Road" },
  "Slot canyon, Page": { lat: 36.9, lng: -111.41, zone: "America/Phoenix", name: "Slot canyon" },
  "Dinner barn, Springdale": { lat: 37.19, lng: -112.99, zone: "America/Denver", name: "Dinner barn" },
};
/** Minutes of driving from one longitude to another, both ways. */
const DRIVES: Record<string, number> = { "-112.99 -115.15": 160, "-109.58 -115.15": 403, "-111.41 -112.99": 122, "-112.99 -87.91": 1500 };
const west = (s: Spot) => s.lng.toFixed(2);
function fakeMaps() {
  const asked: string[] = [];
  const maps: Maps = {
    find: async (words) => { asked.push(`find ${words}`); return PLACES[words] ?? null; },
    zone: async (at) => { asked.push("zone"); return at.lng < -114 ? "America/Los_Angeles" : "America/Denver"; },
    drive: async (a, b) => { asked.push(`drive ${west(a)} ${west(b)}`); return DRIVES[`${west(a)} ${west(b)}`] ?? DRIVES[`${west(b)} ${west(a)}`] ?? null; },
  };
  return { maps, asked };
}
const HOME = { kind: "flight", title: "Fly home", day: "2027-07-17", at: "04:05", until: "09:40", from: "Las Vegas (LAS)", to: "Chicago (ORD)" };
const CAMP = { title: "Watchman campground", address: "Campground Road, Springdale", checkIn: "2027-07-10", checkOut: "2027-07-17", checkOutBy: "11:00", booked: true };
async function utah(push?: Sender) {
  const fake = fakeMaps(), t = await trip({ maps: fake.maps, push });
  /** What someone's page has once everything has been looked up. */
  const settled = async (b: Browser): Promise<TripView> => {
    for (let n = 0; n < 10; n++) { const v = await t.view(b); if (!v.looking) return v; await new Promise((r) => setTimeout(r, 0)); }
    throw new Error("It never stopped looking");
  };
  const add = async (item: object) => (await t.robin.ok("POST", `${t.T}/items`, item)) as TripView;
  const titles = async () => (await settled(t.robin)).warnings!.map((w) => w.title);
  return { ...t, ...fake, settled, add, titles };
}

describe("when to leave", () => {
  it("is told on a phone, though nobody has opened the trip since the flight was added", async () => {
    const phone = fakePush(), t = await utah(phone.push), now = () => t.clock.now;
    const tell = teller(t.db, { push: phone.push, send: async () => {}, url: "https://trips.example.com", now, look: looker(t.db, t.maps, now).look });
    const at = async (day: string, time: string) => { t.clock.now = momentIn("America/Denver", day, time); await tell(); await new Promise((r) => setTimeout(r, 0)); return phone.got().map((p) => [p.title, p.body]); };
    await t.pat.ok("PUT", `${t.T}/push`, device("pat", "America/Denver"));
    // Straight into the database, as nothing here would be looked up from a page.
    await t.house(CAMP);
    const { items: [{ id }] } = await t.add({ ...HOME, from: "", to: "" });
    t.db.prepare("UPDATE items SET from_place = ?, to_place = ? WHERE id = ?").run(HOME.from, HOME.to, id);
    await at("2027-07-16", "16:50"); await at("2027-07-16", "16:55");
    expect(await at("2027-07-16", "17:00")).toEqual([["Leave tonight by 12:15 AM for your flight", "It's about 2 hours 40 minutes of driving."]]);
    expect(await at("2027-07-16", "23:44")).toEqual([]);
    expect(await at("2027-07-16", "23:46")).toEqual([["Leave by 12:15 AM for your flight", "It's about 2 hours 40 minutes of driving."]]);
    expect(await at("2027-07-16", "23:47")).toEqual([]);
  });
  it("counts back from a flight on the clock where they slept, for everyone", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add(HOME);
    // 4:05 in Las Vegas is 5:05 at the campground. Two hours at the airport and 2 hours 40 of driving before that is 12:25.
    for (const b of [t.robin, t.pat]) expect((await t.settled(b)).leaves).toEqual([{ itemId: expect.any(String), day: "2027-07-17", at: "00:15", to: "Las Vegas (LAS)", from: "Watchman campground", stayId: expect.any(String), minutes: 160, point: "Harry Reid International Airport (LAS)", who: [t.ids.robin, t.ids.pat, t.ids.lee], zone: "America/Denver" }]);
  });
  it("asks about each place and drive once, however many people look", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add(HOME);
    await t.settled(t.robin);
    const before = [...t.asked];
    expect(before.sort()).toEqual(["drive -112.99 -115.15", "find Campground Road, Springdale"]);
    await t.settled(t.pat); await t.settled(t.robin);
    expect(t.asked).toHaveLength(2);
  });
  it("says why it isn't known, and warns about nothing then", async () => {
    const t = await utah();
    await t.house(CAMP);
    const { made } = await t.robin.ok("POST", `${t.T}/items`, { ...HOME, from: "The airport" });
    const v = await t.settled(t.robin);
    expect(v.leaves).toEqual([]);
    expect(v.warnings).toEqual([]);
    expect(Object.values(v.unsure!)).toEqual(["We don't know which airport “The airport” is, so we can't say when to leave. Add its code, like this: Las Vegas (LAS)."]);
    void made;
  });
  it("leaves it to them when they've planned the drive, and after changing planes", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add({ kind: "drive", title: "Drive to the airport", day: "2027-07-17", at: "00:30" });
    await t.add({ ...HOME, until: "09:40" });
    await t.add({ ...HOME, title: "Fly on", from: "Chicago (ORD)", to: "Boston (BOS)", at: "11:30", until: "14:50" });
    expect((await t.settled(t.robin)).leaves).toEqual([]);
  });
  it("is on Home from the evening before until it's time", () => {
    const l = { itemId: "f", day: "2027-07-17", at: "00:15", to: "", from: "", stayId: null, minutes: 160, point: "", who: ["pat"] };
    const at = (day: string, time: string, who = "pat") => leavingTonight([l], who, { day, time });
    expect(at("2027-07-16", "16:59")).toBeUndefined();
    expect(at("2027-07-16", "17:00")).toBe(l);
    expect(at("2027-07-17", "00:15")).toBe(l);
    expect(at("2027-07-17", "00:16")).toBeUndefined();
    expect(at("2027-07-16", "20:00", "lee")).toBeUndefined();
    expect([leaveTitle(l, { day: "2027-07-16" }), leaveTitle(l, { day: "2027-07-17" })]).toEqual(["Leave tonight at 12:15 AM", "Leave at 12:15 AM"]);
  });
  it("doesn't tell anyone else about a place only planners see", async () => {
    const t = await utah();
    await t.house({ ...CAMP, shown: false });
    await t.add(HOME);
    expect((await t.settled(t.robin)).leaves).toHaveLength(1);
    const pat = await t.settled(t.pat);
    expect(pat.leaves).toEqual([]);
    expect(JSON.stringify(pat)).not.toMatch(/Watchman/);
  });
});

describe("what looks like a mistake", () => {
  it("says so when they'd have to leave for a flight in the middle of the night, and why", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add(HOME);
    const [w, ...more] = (await t.settled(t.robin)).warnings!;
    expect(more).toEqual([]);
    expect(w).toMatchObject({ day: "2027-07-17", title: "You'd have to leave at 12:15 AM", facts: ["Fly home", "Watchman campground"], who: [], drive: true, why: [
      "Your flight leaves Las Vegas at 4:05 AM.", "It's about 2 hours 40 minutes of driving from Watchman campground.", "Las Vegas is an hour behind Watchman campground.", "This leaves you 2 hours at the airport."] });
    expect(w!.brief).toBe("It's about 2 hours 40 minutes of driving from Watchman campground, where you are the night before.");
  });
  it("is sent to planners only, and only they can say it's fine", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add(HOME);
    const { key } = (await t.settled(t.robin)).warnings![0]!;
    const pat = await t.settled(t.pat);
    expect([pat.warnings, pat.unsure]).toEqual([undefined, undefined]);
    expect((await t.pat.call("PUT", `${t.T}/fine`, { key })).status).toBe(403);
    expect((await t.pat.call("POST", `${t.T}/items/check`, HOME)).status).toBe(403);
    expect((await t.robin.ok("PUT", `${t.T}/fine`, { key })).warnings).toEqual([]);
    expect((await t.robin.call("PUT", `${t.T}/fine`, { key })).status).toBe(404);
  });
  it("comes back when the flight or the place changes, and not for anything else", async () => {
    const t = await utah();
    const camp = await t.house(CAMP);
    const flight = (await t.add(HOME)).items[0]!.id, fine = async () => t.robin.ok("PUT", `${t.T}/fine`, { key: (await t.settled(t.robin)).warnings![0]!.key });
    await fine();
    await t.robin.ok("PATCH", `${t.T}/items/${flight}`, { note: "Seats by the window", confirmation: "AB12CD" });
    await t.robin.ok("PATCH", `${t.T}/stays/${camp}`, { arriveNote: "The gate is on the left" });
    expect(await t.titles()).toEqual([]);
    await t.robin.ok("PATCH", `${t.T}/items/${flight}`, { at: "05:05" });
    expect(await t.titles()).toEqual(["You'd have to leave at 1:15 AM"]);
    await fine();
    await t.robin.ok("PATCH", `${t.T}/stays/${camp}`, { address: "River Road, Moab" });
    expect(await t.titles()).toEqual(["You'd have to leave at 9:15 PM the night before"]);
  });
  it("leaves alone a flight they can sleep before", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add({ ...HOME, at: "14:05", until: "19:40" });
    const v = await t.settled(t.robin);
    expect([v.warnings, v.leaves!.map((l) => l.at)]).toEqual([[], ["10:15"]]);
  });
  it("says when they'd get to bed after a late landing", async () => {
    const t = await utah();
    await t.house({ ...CAMP, title: "Riverside camp", address: "River Road, Moab" });
    await t.add({ kind: "flight", title: "Fly out", day: "2027-07-10", at: "21:30", until: "23:50", from: "Chicago (ORD)", to: "Las Vegas (LAS)", daysLater: 0 });
    const [w] = (await t.settled(t.robin)).warnings!;
    expect(w).toMatchObject({ title: "You'd get there at 8:15 AM", facts: ["Fly out", "Riverside camp"], day: "2027-07-10" });
    expect(w!.why[1]).toBe("It's about 6 hours 45 minutes of driving to Riverside camp.");
  });
  it("says who has too little time to change planes", async () => {
    const t = await utah();
    const one = (await t.add({ kind: "flight", title: "Boston to Denver", day: "2027-07-10", at: "14:00", until: "17:05", from: "Boston (BOS)", to: "Denver (DEN)" })).items[0]!.id;
    const both = (await t.add({ kind: "flight", title: "Denver to Las Vegas", day: "2027-07-10", at: "17:30", until: "18:40", from: "Denver (DEN)", to: "Las Vegas (LAS)" })).items.map((i) => i.id);
    for (const id of both) await t.lee.ok("PUT", `${t.T}/items/${id}/coming`, { coming: true });
    const [w, ...more] = (await t.settled(t.robin)).warnings!;
    expect(more).toEqual([]);
    expect(w).toMatchObject({ title: "25 minutes to change planes", who: [t.ids.lee], why: ["Lee lands in Denver at 5:05 PM and leaves at 5:30 PM."] });
    await t.robin.ok("PATCH", `${t.T}/items/${one}`, { until: "16:30" });
    expect(await t.titles()).toEqual([]);
  });
  it("says when two things are further apart than the time between them", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add({ title: "Slot canyon tour", day: "2027-07-12", at: "13:00", until: "15:00", place: "Slot canyon, Page" });
    const dinner = (await t.add({ kind: "eat", title: "Dinner", day: "2027-07-12", at: "17:30", place: "Dinner barn, Springdale" })).items.find((i) => i.kind === "eat")!.id;
    const [w] = (await t.settled(t.robin)).warnings!;
    // 3:00 in Arizona is 4:00 in Utah, so there's an hour and a half and not two and a half.
    expect(w).toMatchObject({ title: "Not enough time to get there", facts: ["Slot canyon tour", "Dinner"] });
    expect(w!.why).toContain("It's about 2 hours 5 minutes of driving between them.");
    expect(w!.why).toContain("Clocks are an hour ahead at “Dinner”.");
    await t.robin.ok("PATCH", `${t.T}/items/${dinner}`, { at: "18:30" });
    expect(await t.titles()).toEqual([]);
  });
  it("says when a room is booked for a night they're all on the plane", async () => {
    const t = await utah();
    const camp = await t.house(CAMP);
    await t.add({ kind: "flight", title: "Night flight", day: "2027-07-10", at: "21:30", until: "06:10", daysLater: 1, from: "Boston (BOS)", to: "Lisbon (LIS)" });
    const [w] = (await t.settled(t.robin)).warnings!;
    expect(w).toMatchObject({ title: "Booked for a night you're on the plane", stayId: camp, facts: ["Watchman campground", "Night flight"] });
    await t.robin.ok("PATCH", `${t.T}/stays/${camp}`, { checkIn: "2027-07-11" });
    expect(await t.titles()).toEqual([]);
  });
  it("says when someone who can't come on the dates is still in the costs", async () => {
    const t = await utah();
    const v = await t.robin.ok("POST", `${t.T}/dates`, { choices: [{ from: "2027-07-10", to: "2027-07-17" }] }) as TripView, id = v.dates.choices[0]!.id;
    await t.lee.ok("PUT", `${t.T}/dates/answers`, { answers: { [id]: "no" } });
    await t.robin.ok("POST", `${t.T}/dates/${id}/pick`, {});
    expect(await t.titles()).toEqual([]);
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Firewood", cents: 3000, currency: "USD", paidBy: t.ids.robin, split: [t.ids.robin, t.ids.lee] });
    expect((await t.settled(t.robin)).warnings).toMatchObject([{ title: "Lee said they can't come on these dates", personId: t.ids.lee, who: [] }]);
  });
  it("checks something before it's saved, and leaves nothing behind", async () => {
    const t = await utah();
    await t.house(CAMP);
    const { warnings } = await t.robin.ok("POST", `${t.T}/items/check`, HOME);
    expect(warnings).toMatchObject([{ title: "You'd have to leave at 12:15 AM" }]);
    expect((await t.view(t.robin)).items).toEqual([]);
    const id = (await t.add({ ...HOME, at: "14:05", until: "19:40" })).items[0]!.id;
    expect((await t.robin.ok("POST", `${t.T}/items/check`, { id, at: "04:05", until: "09:40", daysLater: 0 })).warnings).toHaveLength(1);
    expect((await t.view(t.robin)).items[0]!.at).toBe("14:05");
  });
  it("checks something sent in for the people it's for", async () => {
    const t = await utah();
    await t.house(CAMP);
    const { warnings } = await t.robin.ok("POST", `${t.T}/items/check`, { ...HOME, who: [t.ids.lee] });
    expect(warnings).toMatchObject([{ title: "Lee would have to leave at 12:15 AM", who: [t.ids.lee] }]);
  });
  it("needs no map service for what isn't about a drive", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: "One", day: "2027-07-10", at: "14:00", until: "17:05", to: "Denver" });
    const v: TripView = await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: "Two", day: "2027-07-10", at: "17:30", until: "18:40", from: "Denver" });
    expect([v.warnings!.map((w) => w.title), v.looking, v.unsure]).toEqual([["25 minutes to change planes"], false, undefined]);
  });
});

describe("finding where things are", () => {
  it("knows an airport by its code, or by its town when there's one near there", () => {
    const utah = { lat: 37.2, lng: -112.99 };
    for (const words of ["Las Vegas (LAS)", "LAS", "las", "Vegas LAS", "Las Vegas", "Las Vegas airport", "Harry Reid"]) expect(airportIn(words, utah)?.name).toBe("Harry Reid International Airport (LAS)");
    expect(airportIn("Las Vegas", null)).toBeNull();
    expect(airportIn("NEW YORK", { lat: 40.7, lng: -74 })).toBeNull();
    // Two in Chicago, and one called Naples that's in Florida.
    expect(airportIn("Chicago", { lat: 41.9, lng: -87.6 })).toBeNull();
    expect(airportIn("Naples", { lat: 40.8, lng: 14.2 })?.name ?? "").not.toMatch(/APF/);
    expect(airportIn("Portland", { lat: 43.6, lng: -70.3 })?.zone).toBe("America/New_York");
  });
  it("knows an airport by its whole name, wherever they are", () => {
    for (const near of [null, { lat: 19.4, lng: -99.1 }]) expect(airportIn("John F. Kennedy International Airport", near)?.zone).toBe("America/New_York");
    expect(airportIn("Surat Thani Airport, Thailand", null)?.zone).toBe("Asia/Bangkok");
    // Without the word airport it's a town.
    expect(airportIn("Surat Thani", null)).toBeNull();
  });
  it("reads what Geoapify answers, and takes only what it's sure of", () => {
    const row = { lat: 37.2, lon: -112.99, timezone: { name: "America/Denver" }, rank: { confidence: 0.95 } };
    expect(placeIn({ results: [row] })).toEqual({ lat: 37.2, lng: -112.99, zone: "America/Denver" });
    for (const bad of [null, {}, { results: [] }, { results: [{ ...row, rank: { confidence: 0.3 } }] }, { results: [{ ...row, timezone: {} }] }, { results: [{ ...row, timezone: { name: "Nowhere/At all" } }] }]) expect(placeIn(bad)).toBeNull();
    expect([minutesIn({ results: [{ time: 9591.4, distance: 262000 }] }), minutesIn({ results: [] }), minutesIn(null)]).toEqual([160, null, null]);
  });
  it("asks again later when it can't be reached, and isn't asked over and over", async () => {
    const fake = fakeMaps();
    let down = true, tries = 0;
    const t = await trip({ maps: { ...fake.maps, find: (w, n) => { tries++; return down ? Promise.reject(new Error("down")) : fake.maps.find(w, n); } } });
    const quiet = console.error; console.error = () => {};
    try {
      await t.house(CAMP);
      await t.robin.ok("POST", `${t.T}/items`, HOME);
      await new Promise((r) => setTimeout(r, 0));
      expect(await t.view(t.robin)).toMatchObject({ looking: false, leaves: [] });
      expect(tries).toBe(1);
      down = false;
      t.clock.now = new Date(t.clock.now.getTime() + 6 * 60_000);
      for (let n = 0; n < 6; n++) { await t.view(t.robin); await new Promise((r) => setTimeout(r, 0)); }
      expect((await t.view(t.robin)).leaves).toHaveLength(1);
    } finally { console.error = quiet; }
  });
  it("keeps where a place is to within a kilometer, and not its address", async () => {
    const t = await utah();
    await t.house(CAMP);
    await t.add(HOME);
    await t.settled(t.robin);
    const kept = JSON.stringify(t.db.prepare("SELECT * FROM looked_up").all());
    expect(kept).toMatch(/37\.2/);
    expect(kept).not.toMatch(/campground|springdale/i);
  });
  it("says a length of time in words", () => expect([5, 60, 61, 160].map(longText)).toEqual(["5 minutes", "1 hour", "1 hour 1 minute", "2 hours 40 minutes"]));
});
