import { describe, expect, it } from "vitest";
import { aheadCard, bookFor, dayAhead, groupMessage, leftToday, notKnown, toPack } from "../../shared/tomorrow.ts";
import { rideCalled, rideOn, ridePlaces, stationPlace } from "../../shared/taxis.ts";
import type { Item, Person, Stay, TripView } from "../../shared/types.ts";
import { trip as app } from "./helpers.ts";

const person = (id: string, name: string, more: Partial<Person> = {}): Person => ({ id, name, color: 0, planner: false, joined: true, email: null, ready: true, wants: null, arrives: null, leaves: null, ...more });
const kit = person("kit", "Kit"), lou = person("lou", "Lou"), noor = person("noor", "Noor", { planner: true });
const item = (more: Partial<Item>): Item => ({ id: more.title ?? "x", kind: "do", activity: null, title: "Something", status: "firm", day: "2027-06-11", draftDay: null, at: null, until: null, place: "", note: "", url: "", confirmation: "", driveMinutes: null, from: "", to: "", airline: "", flightNumber: "", daysLater: 0, book: false, bookBy: null, booker: null, addedBy: null, talk: { count: 0, comments: null, unread: [] } as never, in: [], out: [], lastDay: null, ...more });
const stay = (more: Partial<Stay>): Stay => ({ id: more.title, title: "", address: "", town: "", booked: true, shown: true, who: [], checkIn: null, checkOut: null, checkInFrom: "", checkOutBy: "", leaveNote: "", doorCode: "", confirmation: "", arriveNote: "", lat: null, lng: null, spot: "exact", ...more }) as Stay;
const cottage = stay({ title: "Harbor cottage", address: "12 Harbor Road, Gull Cove", checkIn: "2027-06-11", checkOut: "2027-06-13", checkInFrom: "16:00", checkOutBy: "10:00", leaveNote: "Put the key back in box 4471.", doorCode: "4471", confirmation: "HM-20418" });
const cabin = stay({ title: "Dune cabin", address: "3 Dune Lane, Pine Point", checkIn: "2027-06-13", checkOut: "2027-06-14", checkInFrom: "15:00", checkOutBy: "11:00" });
const flight = item({ id: "flight", kind: "flight", title: "Fly to Halifax", at: "10:40", until: "13:50", from: "Toronto (YYZ)", to: "Halifax (YHZ)", in: ["kit", "lou"], confirmation: "QX7R2P" });
const dinner = item({ id: "dinner", kind: "eat", title: "Dinner at the pier", at: "18:30", book: true });
const uber = item({ id: "uber", kind: "taxi", title: "Uber to the airport", airline: "Uber", to: "the airport", at: "07:45", in: ["kit", "lou"], book: true, drop: { lat: 43.7, lng: -79.6, name: "Toronto Pearson" } });
const drives = { personId: "noor", way: "there" as const, how: "drive" as const, at: "15:00", note: "" };
const trip = (more: Partial<TripView> = {}): TripView => ({ id: "t", title: "Cape weekend", me: "kit", startsOn: "2027-06-11", endsOn: "2027-06-14", timeZone: "America/Halifax", timeChanges: [], people: [noor, kit, lou], items: [flight, dinner], stays: [cottage, cabin], travel: [drives], cars: [], packing: [], leaves: [], taxis: [], zones: {}, ...more }) as unknown as TripView;
const on = (day: string, time = "18:00") => ({ day, time });
const card = (t: TripView, p: Person, now = on("2027-06-10")) => aheadCard(t, p, dayAhead(t, p, now)!);

describe("which days have a day before", () => {
  const why = (p: Person, day: string, time?: string, t = trip()) => dayAhead(t, p, on(day, time))?.why ?? null;
  it("is all day on the day before the trip", () => {
    expect([why(kit, "2027-06-09"), why(kit, "2027-06-10", "07:00"), why(kit, "2027-06-10", "23:00")]).toEqual([null, "start", "start"]);
  });
  it("is from 5 PM before changing places and going home, and not on other evenings", () => {
    expect([why(kit, "2027-06-11", "20:00"), why(kit, "2027-06-12", "16:59"), why(kit, "2027-06-12", "17:00"), why(kit, "2027-06-13", "17:00"), why(kit, "2027-06-14", "20:00")]).toEqual([null, null, "move", "home", null]);
  });
  it("is before a day they travel, but not on a train they aren't on", () => {
    const train = item({ id: "train", kind: "train", title: "Train to the cape", day: "2027-06-12", at: "09:00", in: ["lou"] }), t = trip({ items: [flight, train] });
    expect([why(lou, "2027-06-11", "18:00", t), why(kit, "2027-06-11", "18:00", t)]).toEqual(["travel", null]);
  });
  it("goes by somebody's own days", () => {
    const late = person("kit", "Kit", { arrives: "2027-06-12", leaves: "2027-06-13" });
    expect([why(late, "2027-06-10"), why(late, "2027-06-11", "09:00"), why(late, "2027-06-12", "18:00"), why(late, "2027-06-13", "18:00")]).toEqual([null, "start", "home", null]);
  });
  it("starts with the overnight flight that gets somebody there late", () => {
    const over = item({ id: "over", kind: "flight", title: "Overnight", day: "2027-06-12", at: "20:15", until: "09:30", daysLater: 1, from: "Oslo (OSL)", to: "Halifax (YHZ)", in: ["kit"] });
    const late = person("kit", "Kit", { arrives: "2027-06-13" }), t = trip({ items: [over], people: [noor, late, lou] });
    expect([why(late, "2027-06-10", "18:00", t), why(late, "2027-06-11", "09:00", t), why(late, "2027-06-12", "18:00", t), why(late, "2027-06-12", "20:30", t)]).toEqual([null, "start", null, "move"]);
    expect(card(t, late, on("2027-06-11"))!.title).toBe("Be at the airport by 6:15 PM");
    expect(card(t, late, on("2027-06-12", "20:30"))!.title).toBe("You land in Halifax at 9:30 AM");
  });
  it("waits for what leaves tonight, and needs dates", () => {
    const night = item({ id: "night", kind: "flight", title: "Night flight", day: "2027-06-12", at: "22:00", until: "06:00" }), t = trip({ items: [night] });
    expect([why(kit, "2027-06-12", "18:00", t), why(kit, "2027-06-12", "22:30", t)]).toEqual([null, "move"]);
    expect(why(kit, "2027-06-10", "18:00", trip({ startsOn: null, endsOn: null }))).toBeNull();
  });
});

describe("the first thing to know about tomorrow", () => {
  it("is when to be at the airport", () => {
    expect(card(trip(), kit)).toEqual({ title: "Be at the airport by 8:40 AM", lines: ["Your flight leaves Toronto at 10:40 AM."], go: { label: "Directions to the airport", place: "Toronto (YYZ) airport" }, to: flight });
  });
  it("says tonight when it is tonight", () => {
    const early = { ...flight, at: "01:15", until: "04:30" };
    expect(card(trip({ items: [early] }), kit)).toMatchObject({ title: "Be at the airport tonight by 11:15 PM", lines: ["Your flight leaves Toronto at 1:15 AM tomorrow."] });
  });
  it("is when to leave, from somewhere on the trip", () => {
    const home = { ...flight, id: "home", day: "2027-06-14", at: "15:00", until: "16:30", from: "Halifax (YHZ)", to: "Toronto (YYZ)" };
    const leave = { itemId: "home", day: "2027-06-14", at: "11:20", to: "Halifax (YHZ)", from: "Dune cabin", stayId: "Dune cabin", minutes: 100, point: "Halifax Stanfield (YHZ)", who: ["kit", "lou"] };
    const t = trip({ items: [home], leaves: [leave] as never });
    expect(card(t, kit, on("2027-06-13"))).toEqual({ title: "Leave by 11:20 AM", lines: ["Your flight leaves Halifax at 3:00 PM.", "It's about 1 hour 40 minutes of driving."], go: { label: "Directions to the airport", place: "Halifax Stanfield (YHZ)" }, driving: true, to: home });
    expect(card({ ...t, leaves: [{ ...leave, at: "00:15" }] as never }, kit, on("2027-06-13"))!.title).toBe("Leave tonight at 12:15 AM");
  });
  it("is the ride, once there is one", () => {
    const t = trip({ items: [uber, flight] });
    expect(card(t, kit)).toEqual({ title: "Book your Uber for 7:45 AM", lines: ["It opens with the airport filled in. Pick the time there."], ride: uber });
    const booked = { ...uber, book: false };
    expect(card(trip({ items: [booked, flight] }), kit)).toEqual({ title: "Your Uber comes at 7:45 AM", lines: ["Be at the airport by 8:40 AM.", "Your flight leaves Toronto at 10:40 AM."], ride: booked });
    // Somebody else's ride isn't theirs.
    expect(card(trip({ items: [{ ...uber, in: ["lou"] }, flight] }), kit)!.title).toBe("Be at the airport by 8:40 AM");
  });
  it("says when a ride comes too late, or when its time isn't known", () => {
    expect(card(trip({ items: [{ ...uber, at: "09:00", book: false }, flight] }), kit)!.lines).toEqual(["Be at the airport by 8:40 AM.", "It comes after that, so you'd be late.", "Your flight leaves Toronto at 10:40 AM."]);
    expect(card(trip({ items: [{ ...uber, at: null }, flight] }), kit)).toMatchObject({ title: "Book your Uber", lines: [expect.any(String), "Be at the airport by 8:40 AM."] });
  });
  it("names a taxi the group added, and what it takes to book it", () => {
    const by = (airline: string, more = {}) => card(trip({ items: [{ ...uber, title: `${airline} to the airport`, airline, ...more }, flight], taxis: [{ id: "c", name: "Cove Taxi", phone: "902-555-0142", url: "", note: "", addedBy: "noor" }, { id: "h", name: "The hotel's driver", phone: "", url: "", note: "Ask the front desk the night before", addedBy: "noor" }] }), kit)!;
    expect(by("Cove Taxi")).toMatchObject({ title: "Book Cove Taxi for 7:45 AM", lines: ["Call 902-555-0142."] });
    expect(by("The hotel's driver")).toMatchObject({ title: "Book the hotel's driver for 7:45 AM", lines: ["Ask the front desk the night before"] });
    expect(by("The hotel's driver", { book: false }).title).toBe("The hotel's driver comes at 7:45 AM");
    expect(by("Taxi")).toMatchObject({ title: "Book your taxi for 7:45 AM", lines: ["Be at the airport by 8:40 AM."] });
    expect(by("Lyft").lines).toEqual(["Put in where you're going, and pick the time there."]);
  });
  it("says what isn't known about it", () => {
    expect(card(trip({ items: [{ ...flight, at: null, until: null }] }), kit)).toEqual({ title: "Fly to Halifax tomorrow", lines: ["We don't know when to be at the airport, because nobody has added the flight's time."] });
  });
  it("is when they get there, for somebody with their own way", () => {
    expect(card(trip(), noor)).toEqual({ title: "You get there at 3:00 PM", lines: ["You're driving."], go: { label: "Directions to Harbor cottage", place: "12 Harbor Road, Gull Cove" } });
    expect(card(trip({ items: [], travel: [] }), kit)).toMatchObject({ title: "Cape weekend starts tomorrow", lines: [] });
  });
  it("is checking out, with what to do first", () => {
    expect(card(trip(), kit, on("2027-06-12"))).toEqual({ title: "Check out by 10:00 AM", lines: [], leaving: cottage });
    const home = { personId: "kit", way: "home" as const, how: "drive" as const, at: "12:00", note: "" };
    expect(card(trip({ travel: [home] }), kit, on("2027-06-13"))).toEqual({ title: "Check out by 11:00 AM", lines: ["You leave for home at 12:00 PM.", "You're driving."], leaving: cabin });
    expect(card(trip({ travel: [{ ...home, at: "07:00" }] }), kit, on("2027-06-13"))!.title).toBe("You leave for home at 7:00 AM");
  });
  it("is landing, after a night on a plane", () => {
    const night = { ...flight, day: "2027-06-11", at: "22:00", until: "07:10", daysLater: 1, in: [] }, later = { ...cottage, checkIn: "2027-06-12" };
    expect(card(trip({ items: [night], stays: [later] }), kit, on("2027-06-11", "23:00"))).toMatchObject({ title: "You land in Halifax at 7:10 AM", go: { label: "Directions to Harbor cottage" } });
  });
});

describe("what's left for tomorrow", () => {
  const ahead = (t: TripView, p: Person, now = on("2027-06-10")) => dayAhead(t, p, now)!;
  it("is packing their own things, and what they're bringing", () => {
    const pack = (id: string, more: object) => ({ id, title: id, mine: false, buy: false, broughtBy: null, leftBy: null, packed: false, ...more });
    expect(toPack({ packing: [pack("coat", { mine: true }), pack("socks", { mine: true, packed: true }), pack("spray", { broughtBy: "kit" }), pack("rope", { broughtBy: "lou" }), pack("tent", {}), pack("coffee", { buy: true, broughtBy: "kit" }), pack("hat", { everyone: true })] }, "kit").map((x) => x.id)).toEqual(["coat", "spray", "hat"]);
  });
  it("is booking: everything for a planner, and their own ride for anyone", () => {
    const t = trip({ items: [uber, flight, dinner] }), of = (p: Person) => bookFor(t, p, ahead(t, p), aheadCard(t, p, ahead(t, p))).map((i) => i.id);
    expect(of(noor)).toEqual(["uber", "dinner"]);
    // Kit's card is about the ride already.
    expect(of(kit)).toEqual([]);
    const later = { ...uber, id: "later", at: "14:15", to: "Harbor cottage" };
    expect(bookFor(trip({ items: [flight, later] }), kit, ahead(t, kit), null).map((i) => i.id)).toEqual(["later"]);
  });
  it("is what nobody has said", () => {
    const bare = { ...cottage, address: "", checkInFrom: "" }, t = trip({ items: [{ ...flight, at: null }], stays: [bare], travel: [] });
    expect(notKnown(t, kit, ahead(t, kit))).toEqual([{ title: "What time the flight leaves", href: "item/flight" }, { title: "Harbor cottage's address", href: "edit/Harbor cottage" }, { title: "When you can check in", href: "edit/Harbor cottage" }]);
    expect(notKnown(t, noor, ahead(t, noor))[0]).toEqual({ title: "How you're getting there", href: "travel", own: true });
    expect(notKnown(trip(), kit, ahead(trip(), kit))).toEqual([]);
    // Nobody sleeps there on the last night.
    expect(notKnown(trip(), kit, ahead(trip(), kit, on("2027-06-13"))).map((x) => x.title)).toEqual(["How you're getting home"]);
    expect(notKnown(trip({ stays: [cabin] }), kit, ahead(trip(), kit)).map((x) => x.title)).toEqual(["Where you sleep tomorrow night"]);
  });
  it("keeps today only while something of it is still to come", () => {
    const now = on("2027-06-11", "19:00");
    expect(leftToday([flight, dinner], now)).toBe(false);
    expect(leftToday([{ ...dinner, until: "20:30" }], now)).toBe(true);
    expect(leftToday([{ ...dinner, at: null }], now)).toBe(true);
    expect(leftToday([{ ...dinner, at: null, status: "skipped" }], now)).toBe(false);
  });
});

describe("tomorrow's plan as a message", () => {
  const says = (t: TripView, now = on("2027-06-10")) => groupMessage(t, dayAhead(t, noor, now)!);
  it("says what each of them needs, together where it's the same", () => {
    expect(says(trip())).toBe(`Tomorrow is Friday, June 11.

Noor: driving, and there by 3:00 PM.
Kit and Lou: be at the airport in Toronto by 8:40 AM. Your flight leaves at 10:40 AM.

We're staying at Harbor cottage, 12 Harbor Road, Gull Cove. Check in is from 4:00 PM.

6:30 PM: Dinner at the pier

The rest is in the app.`);
  });
  it("has who's doing what that day, and not what's done or nobody's", () => {
    const job = (id: string, more: object) => ({ id, title: id, day: "2027-06-13", at: null, note: "Ask Dee", who: "kit", done: false, addedBy: "noor", given: null, leftBy: null, cant: null, ...more });
    const jobs = [job("Get the bikes", { at: "09:00" }), job("Get ice", { who: "noor" }), job("Done already", { done: true }), job("Nobody's", { who: null }), job("Another day", { day: "2027-06-12" })];
    const text = says(trip({ jobs }), on("2027-06-12"));
    expect(text).toContain("Who's doing what:\nNoor: Get ice.\nKit: Get the bikes at 9:00 AM.");
    expect(text).not.toMatch(/Done already|Nobody's|Another day|Ask Dee/);
  });
  it("never has a door code, a confirmation number, a place's note or a place only planners see", () => {
    for (const day of ["2027-06-10", "2027-06-12", "2027-06-13"]) expect(says(trip(), on(day))).not.toMatch(/4471|QX7R2P|HM-20418|key/);
    expect(says(trip({ stays: [{ ...cottage, shown: false }] }))).not.toContain("Harbor cottage");
  });
  it("has moving, a ride, and who something is for", () => {
    const t = trip({ items: [item({ id: "whales", title: "Whale watching", day: "2027-06-13", at: "12:30", in: ["kit"] }), item({ id: "nap", title: "Nap", day: "2027-06-13", status: "optional" }), item({ id: "no", title: "Golf", day: "2027-06-13", status: "skipped" })] });
    expect(says(t, on("2027-06-12"))).toBe(`Tomorrow is Sunday, June 13.

Check out of Harbor cottage by 10:00 AM.
We're staying at Dune cabin, 3 Dune Lane, Pine Point. Check in is from 3:00 PM.

12:30 PM: Whale watching, for Kit
Nap (optional)

The rest is in the app.`);
    expect(says(trip({ items: [uber, flight] }))).toContain("Kit and Lou: be at the airport in Toronto by 8:40 AM. Your Uber comes at 7:45 AM. Your flight leaves at 10:40 AM.");
  });
  it("asks whoever hasn't said, and says who's at which place", () => {
    const t = trip({ items: [], travel: [drives], stays: [{ ...cottage, who: ["noor", "kit"] }, { ...cabin, checkIn: "2027-06-11", who: ["lou"], checkInFrom: "" }] });
    expect(says(t)).toContain("Kit and Lou: how are you getting there?\n\nNoor and Kit are staying at Harbor cottage, 12 Harbor Road, Gull Cove. Check in is from 4:00 PM.\nLou is staying at Dune cabin, 3 Dune Lane, Pine Point.");
  });
  it("has nothing for somebody who has gone home, unless they're in for it", () => {
    const train = item({ id: "train", kind: "train", title: "Train on", day: "2027-06-13", at: "09:00", from: "Gull Cove Station" });
    const t = trip({ items: [train], people: [noor, kit, person("lou", "Lou", { leaves: "2027-06-12" })] });
    expect(says(t, on("2027-06-12"))).toContain("Everyone: be at Gull Cove Station by 8:40 AM. Your train leaves at 9:00 AM.");
    expect(says(t, on("2027-06-12"))).not.toContain("Lou");
    expect(says({ ...t, items: [{ ...train, in: ["lou"] }] }, on("2027-06-12"))).toContain("Lou: be at Gull Cove Station by 8:40 AM.");
  });
  it("leaves out when to check out for whoever has to leave before then, and says who lands", () => {
    const train = item({ id: "train", kind: "train", title: "Train on", day: "2027-06-13", at: "09:00", from: "Gull Cove Station" });
    const over = item({ id: "over", kind: "flight", title: "Overnight", day: "2027-06-12", at: "20:15", until: "09:30", daysLater: 1, to: "Halifax (YHZ)", in: ["lou"] });
    const leaves = [{ itemId: "train", day: "2027-06-13", at: "08:10", to: "Gull Cove Station", from: "Harbor cottage", stayId: cottage.id, minutes: 30, point: "x", who: ["kit"], zone: "America/Halifax" }];
    const text = says(trip({ items: [{ ...train, in: ["kit"] }, over], leaves, people: [noor, kit, person("lou", "Lou", { arrives: "2027-06-13" })] }), on("2027-06-12"));
    expect(text).toContain("Kit: leave by 8:10 AM. Your train leaves at 9:00 AM.\nLou: landing in Halifax at 9:30 AM.");
    expect(text).toContain("\nNoor: check out of Harbor cottage by 10:00 AM.");
  });
});

it("works from what the server sends", async () => {
  const t = await app();
  await t.house({ title: "Harbor cottage", address: "12 Harbor Road, Gull Cove", checkIn: "2027-07-10", checkOut: "2027-07-17", checkInFrom: "16:00", booked: true, shown: true });
  await t.robin.ok("POST", `${t.T}/items`, { ...{ kind: "flight", title: "Fly out", day: "2027-07-10", at: "10:40", until: "13:50", from: "Toronto (YYZ)", to: "Halifax (YHZ)" } });
  await t.pat.ok("POST", `${t.T}/items`, { kind: "taxi", airline: "Uber", to: "the airport", place: "Toronto (YYZ)", day: "2027-07-10", at: "07:45", book: true });
  const card = async (b: typeof t.pat) => { const v = await t.view(b), me = v.people.find((p) => p.id === v.me)!; return aheadCard(v, me, dayAhead(v, me, on("2027-07-09"))!)!; };
  expect(await card(t.pat)).toMatchObject({ title: "Book your Uber for 7:45 AM", lines: ["It opens with the airport filled in. Pick the time there."] });
  expect(await card(t.lee)).toMatchObject({ title: "Be at the airport by 8:40 AM" });
});

describe("planning a ride", () => {
  it("starts from where they could need one that day", () => {
    const t = trip(), to = (p: Person, day: string) => ridePlaces(t, p, day).map((x) => [x.to, x.place]);
    expect(to(kit, "2027-06-11")).toEqual([["the airport", "Toronto (YYZ) airport"], ["Harbor cottage", "12 Harbor Road, Gull Cove"]]);
    // Not on the flight.
    expect(to(noor, "2027-06-11")).toEqual([["Harbor cottage", "12 Harbor Road, Gull Cove"]]);
    expect(to(kit, "2027-06-13")).toEqual([["Dune cabin", "3 Dune Lane, Pine Point"], ["Harbor cottage", "12 Harbor Road, Gull Cove"]]);
    expect(ridePlaces(trip({ stays: [] }), noor, "2027-06-11")).toEqual([]);
  });
  it("goes on from a flight to where they sleep that night, on the day it lands", () => {
    const on = { ...uber, id: "lyft", to: "Harbor cottage", at: "14:15" };
    expect(rideOn(trip(), kit, flight)).toEqual({ day: "2027-06-11", to: "Harbor cottage", place: "12 Harbor Road, Gull Cove", ride: undefined });
    expect(rideOn(trip({ items: [flight, on] }), kit, flight)!.ride).toBe(on);
    expect(rideOn(trip({ items: [flight, { ...on, in: ["lou"] }] }), kit, flight)!.ride).toBeUndefined();
    // They were in the air the first night, so they haven't been there yet.
    expect(rideOn(trip(), kit, { ...flight, at: "22:00", until: "00:30", daysLater: 1 })).toMatchObject({ day: "2027-06-12", to: "Harbor cottage" });
    // Back from a day out, to where they've slept already.
    expect(rideOn(trip(), kit, { ...flight, day: "2027-06-12" })).toBeNull();
    expect(rideOn(trip({ stays: [] }), kit, flight)).toBeNull();
  });
  it("names the airport or station only when that's not said already", () => {
    const place = (kind: Item["kind"], from: string, at = "") => stationPlace({ kind, from, place: at });
    expect([place("flight", "Toronto (YYZ)"), place("flight", "Halifax airport"), place("flight", "Toronto", "Terminal 3"), place("train", "Truro"), place("bus", "Truro"), place("boat", "Gull Cove"), place("flight", "")])
      .toEqual(["Toronto (YYZ) airport", "Halifax airport", "Terminal 3", "Truro station", "Truro bus station", "Gull Cove", ""]);
  });
  it("is called what people call it", () => {
    expect(["Taxi", "Uber", "Cove Taxi", "The hotel's driver"].map((by) => rideCalled(by))).toEqual(["your taxi", "your Uber", "Cove Taxi", "the hotel's driver"]);
  });
});
