import { describe, expect, it } from "vitest";
import { affects, changesBetween, statesOf, type Change } from "../../shared/changes.ts";
import { wordsOf } from "../../shared/changeWords.ts";
import { whatElse } from "../../shared/off.ts";
import { aboardDuring, doubleBooked, notPicked, yourDay } from "../../shared/rules.ts";
import { beThereBy, placeZones, rideHint, rideZone } from "../../shared/taxis.ts";
import { timeline } from "../../shared/timeline.ts";
import { travelParts } from "../../shared/rides.ts";
import type { Item, Person, TripView } from "../../shared/types.ts";
import { type Browser, guest, trip } from "./helpers.ts";

const item = (more: Partial<Item>): Item => ({ id: "x", kind: "do", activity: null, title: "Something", status: "firm", day: "2027-07-10", draftDay: null, at: null, until: null, place: "", note: "", url: "", confirmation: "", driveMinutes: null, from: "", to: "", airline: "", flightNumber: "", daysLater: 0, book: false, bookBy: null, booker: null, addedBy: null, talk: { count: 0, comments: null, unread: [] } as never, in: [], out: [], lastDay: null, ...more });
const [kit, lou, noor] = ["kit", "lou", "noor"].map((n) => guest(n) as Person);
const flight = item({ id: "flight", kind: "flight", title: "Fly to Halifax", at: "10:40", until: "13:50", from: "Toronto (YYZ)", to: "Halifax (YHZ)" });
const uber = item({ id: "uber", kind: "taxi", title: "Uber to the airport", airline: "Uber", to: "the airport", at: "07:45", in: ["kit", "lou"] });
const RIDE = { kind: "taxi", airline: "Uber", to: "the airport", place: "Toronto (YYZ)", day: "2027-07-10", at: "07:45" };

type Trip = Pick<Awaited<ReturnType<typeof trip>>, "T">;
/** Adds something, and says which it is. */
async function plan(t: Trip, b: Browser, more: object = {}): Promise<string> {
  const had = new Set(((await b.ok("GET", t.T)) as TripView).items.map((i) => i.id));
  return ((await b.ok("POST", `${t.T}/items`, { ...RIDE, ...more })) as TripView).items.find((i) => !had.has(i.id))!.id;
}
const taxi = async (t: Trip, b: Browser, body: object): Promise<string> => ((await b.ok("POST", `${t.T}/taxis`, body)) as TripView).taxis!.at(-1)!.id;

describe("a ride on the plan", () => {
  it("is only for the people in it", () => {
    expect(yourDay([uber], kit, [kit, lou, noor]).mine).toEqual([uber]);
    expect(yourDay([uber], noor, [kit, lou, noor]).others).toEqual([uber]);
  });
  it("isn't at the same time as anything, because how long it takes isn't known", () => {
    const dinner = item({ id: "dinner", kind: "eat", at: "18:30", in: ["kit"] }), home = item({ ...uber, id: "home", at: "19:15", in: ["kit"] });
    expect(doubleBooked([dinner, home], "kit", home)).toEqual([]);
    expect(notPicked([{ ...dinner, in: [] }, { ...home, in: ["lou"] }], [kit, lou])).toEqual([]);
    // A train at 8:20 isn't during a taxi at 7:45.
    const train = item({ id: "train", kind: "train", at: "08:20", until: "10:00" });
    expect(aboardDuring([train, uber], kit, [kit, lou], uber)).toBeUndefined();
  });
  it("is caught when it comes while they're still in the air", () => {
    const late = item({ ...uber, id: "late", at: "13:30", in: ["kit"] });
    expect(aboardDuring([flight, late], kit, [kit, lou], late)).toBe(flight);
    expect(aboardDuring([flight, { ...late, at: "13:50" }], kit, [kit, lou], { ...late, at: "13:50" })).toBeUndefined();
  });
  it("goes on the day after checking out, and before arriving", () => {
    const order = (items: Item[], out: object | undefined, into: object | undefined) => timeline(items, out as never, into as never, null).map((e) => (e.kind === "item" ? e.item.id : e.kind));
    const cottage = { title: "Harbor cottage", address: "12 Harbor Road", checkInFrom: "13:00", checkOutBy: "" }, cabin = { title: "Dune cabin", address: "", checkInFrom: "", checkOutBy: "11:00" };
    const there = item({ ...uber, id: "there", to: "Harbor cottage", at: "14:15" });
    expect(order([uber, flight, there], cabin, cottage)).toEqual(["out", "uber", "flight", "there", "in"]);
    // Dinner that evening isn't how they get there.
    expect(order([uber, flight, item({ ...uber, id: "dinner", to: "the pier", at: "18:00" })], undefined, cottage)).toEqual(["uber", "flight", "in", "dinner"]);
    // Moving with only a taxi.
    expect(order([item({ ...there, at: "10:00" })], cabin, cottage)).toEqual(["out", "there", "in"]);
    // One to breakfast, hours before the flight, isn't leaving.
    expect(order([item({ ...uber, id: "breakfast", at: "08:00", to: "Dot's" }), item({ ...flight, at: "18:00", until: "20:00" })], cabin, undefined)).toEqual(["breakfast", "out", "flight"]);
  });
  it("is under getting around on the Travel page, with who's in it", () => {
    const { around } = travelParts({ startsOn: "2027-07-10", endsOn: "2027-07-14", items: [flight, uber], people: [kit, lou, noor] }, "kit");
    expect(around.map((r) => [r.item!.id, r.people.map((p) => p.id)])).toEqual([["uber", ["kit", "lou"]]]);
  });
  it("is for a move between two stops only when it says it goes there", () => {
    const stops = [{ id: "a", name: "Bangkok", firstDay: "2027-07-10", lastDay: "2027-07-12" }, { id: "b", name: "Pattaya", firstDay: "2027-07-12", lastDay: "2027-07-14" }];
    const across = item({ ...uber, id: "across", to: "Pattaya", day: "2027-07-12" }), dinner = item({ ...uber, id: "dinner", to: "the pier", day: "2027-07-12" });
    const { parts, around } = travelParts({ startsOn: "2027-07-10", endsOn: "2027-07-14", items: [across, dinner], people: [kit, lou], stops }, "kit");
    expect(parts.find((p) => p.key === "b")!.rides.map((r) => r.key)).toEqual(["across"]);
    expect(around.map((r) => r.key)).toEqual(["dinner"]);
  });
  it("stays with whoever is off the trip when nobody else is in it", () => {
    const view = { people: [kit, noor], stays: [], cars: [], items: [{ ...uber, in: ["kit"] }], packing: [], souvenirs: [], planned: [], tickets: [] } as unknown as TripView;
    expect(whatElse(view, { ...kit, name: "Kit" }, "2027-03-01")).toEqual([{ kind: "plan", title: "Nobody else is on Uber to the airport", lines: ["It stays on the plan until you take it off"] }]);
  });
});

describe("when to be there", () => {
  it("is two hours before a flight, the day before when it has to be", () => {
    expect(beThereBy(flight)).toEqual({ day: "2027-07-10", time: "08:40" });
    expect(beThereBy({ ...flight, at: "01:15" })).toEqual({ day: "2027-07-09", time: "23:15" });
    expect(beThereBy(item({ kind: "train", at: "08:00" }))!.time).toBe("07:40");
    expect(beThereBy({ ...flight, at: null })).toBeNull();
    expect(beThereBy(item({ at: "08:00" }))).toBeNull();
  });
  it("says what a ride is for, or what they've just come off", () => {
    const t = { items: [flight] }, day = "2027-07-10";
    expect(rideHint(t, kit, day, "07:45")).toBe("Be at the airport by 8:40 AM.");
    expect(rideHint(t, kit, day, "14:15")).toBe("You land in Halifax at 1:50 PM.");
    expect(rideHint(t, kit, day, null, flight)).toBe("Be at the airport by 8:40 AM.");
    expect(rideHint(t, kit, "2027-07-11", "14:15")).toBe("");
    // Between two flights it's about the nearer one.
    const next = item({ ...flight, id: "next", at: "18:00", until: "19:00", from: "Halifax (YHZ)", to: "Sydney (YQY)" });
    expect(rideHint({ items: [flight, next] }, kit, day, "14:15")).toBe("You land in Halifax at 1:50 PM.");
    expect(rideHint({ items: [flight, next] }, kit, day, "17:30")).toBe("Be at the airport by 4:00 PM.");
  });
  it("is in the country they're in at the time", () => {
    const zones = { "flight:from": "America/Toronto", "flight:to": "Asia/Bangkok", hut: "Asia/Bangkok" };
    const t = { items: [flight], people: [kit], stays: [{ id: "hut", booked: true, who: [], checkIn: "2027-07-10", checkOut: "2027-07-14" }], timeZone: "Asia/Bangkok", timeChanges: [], zones } as unknown as TripView;
    expect(rideZone(t, kit, "2027-07-10", "07:45")).toBe("America/Toronto");
    expect(rideZone(t, kit, "2027-07-10", "14:15")).toBe("Asia/Bangkok");
    expect(rideZone(t, kit, "2027-07-11", "09:00")).toBe("Asia/Bangkok");
    // Where a flight from home leaves isn't where the trip is, so it's not known.
    expect(rideZone({ ...t, zones: { hut: "Asia/Bangkok" } }, kit, "2027-07-10", "07:45")).toBeNull();
  });
});

describe("where a flight leaves from", () => {
  const zones = (more: object) => placeZones({ stays: [], items: [item({ ...flight, from: "", to: "", ...more })] }, { zone: () => null, place: () => null, airport: (words) => ({ lat: 0, lng: 0, zone: "America/New_York", name: words }) });

  it("is the airport it says it's at, when From is empty", () => {
    expect(zones({ place: "John F. Kennedy International Airport" })).toEqual({ "flight:from": "America/New_York" });
    expect(zones({ place: "Toronto (YYZ)" })).toEqual({ "flight:from": "America/New_York" });
    expect(zones({ place: "12 Airport Road" })).toEqual({});
  });
});

describe("saving a ride", () => {
  const rides = (v: TripView) => v.items.filter((i) => i.kind === "taxi");
  const add = (t: Trip, b: Browser, more: object = {}) => plan(t, b, more);

  it("is for anyone, and is theirs unless they say who else is in it", async () => {
    const t = await trip();
    await add(t, t.pat, { book: true });
    expect(rides(await t.view(t.lee))[0]).toMatchObject({ title: "Uber to the airport", airline: "Uber", to: "the airport", at: "07:45", book: true, in: [t.ids.pat], addedBy: t.ids.pat, status: "firm" });
    await add(t, t.pat, { airline: "uber", who: [t.ids.pat, t.ids.lee] });
    expect(rides(await t.view(t.robin))[1]).toMatchObject({ title: "Uber to the airport", in: [t.ids.pat, t.ids.lee] });
    // Everything else on a day is still only a planner's.
    expect((await t.pat.call("POST", `${t.T}/items`, { kind: "eat", title: "Dinner", day: "2027-07-10" })).status).toBe(403);
  });
  it("is changed by whoever is in it, whoever added it, or a planner", async () => {
    const t = await trip(), id = await add(t, t.pat);
    expect(await t.lee.call("PATCH", `${t.T}/items/${id}`, { at: "08:00" })).toMatchObject({ status: 403 });
    expect(await t.lee.call("DELETE", `${t.T}/items/${id}`)).toMatchObject({ status: 403 });
    await t.robin.ok("PATCH", `${t.T}/items/${id}`, { who: [t.ids.pat, t.ids.lee], whoWas: [t.ids.pat] });
    await t.lee.ok("PATCH", `${t.T}/items/${id}`, { airline: "Lyft", book: false });
    expect(rides(await t.view(t.pat))[0]).toMatchObject({ title: "Lyft to the airport", at: "07:45", place: "Toronto (YYZ)" });
    await t.lee.ok("DELETE", `${t.T}/items/${id}`);
    expect(rides(await t.view(t.pat))).toEqual([]);
  });
  it("keeps whoever somebody else put in it since the page was opened", async () => {
    const t = await trip(), id = await add(t, t.pat);
    await t.robin.ok("PATCH", `${t.T}/items/${id}`, { who: [t.ids.pat, t.ids.lee], whoWas: [t.ids.pat] });
    await t.pat.ok("PATCH", `${t.T}/items/${id}`, { who: [t.ids.pat, t.ids.robin], whoWas: [t.ids.pat] });
    expect([...rides(await t.view(t.pat))[0]!.in].sort()).toEqual([t.ids.lee, t.ids.pat, t.ids.robin].sort());
  });
  it("always has somebody in it", async () => {
    const t = await trip(), id = await add(t, t.pat);
    expect(await t.pat.call("PATCH", `${t.T}/items/${id}`, { who: [] })).toMatchObject({ status: 400, json: { error: "Pick who's in it. If nobody is, take the ride off the plan." } });
    expect(await t.pat.call("PUT", `${t.T}/items/${id}/coming`, { coming: false })).toMatchObject({ status: 409 });
    await t.lee.ok("PUT", `${t.T}/items/${id}/coming`, { coming: true });
    await t.pat.ok("PUT", `${t.T}/items/${id}/coming`, { coming: null });
    expect(rides(await t.view(t.pat))[0]!.in).toEqual([t.ids.lee]);
  });
  it("refuses what it can't keep, and says why", async () => {
    const t = await trip(), id = await add(t, t.robin), put = async (b: object) => (await t.robin.call("PATCH", `${t.T}/items/${id}`, b)).json.error;
    expect(await put({ day: "2027-08-01" })).toBe("That day isn't part of the trip.");
    expect(await put({ day: null })).toBe("Pick the day of the ride.");
    expect(await put({ kind: "drive" })).toMatch(/can't become something else/);
    expect(await put({ title: "Something" })).toMatch(/named after/);
    expect(await put({ who: ["nobody"] })).toBe("Pick people who are on the trip.");
    const dinner = await plan(t, t.robin, { kind: "eat", title: "Dinner", airline: "", to: "" });
    expect((await t.robin.call("PATCH", `${t.T}/items/${dinner}`, { kind: "taxi" })).status).toBe(400);
    // A page from before there were rides sends back everything it has.
    expect(await put({ kind: "taxi", title: "Uber to the airport", day: "2027-07-10", at: "08:00", until: null, from: "", to: "", airline: "", book: false })).toBeUndefined();
    expect(rides(await t.view(t.robin))[0]).toMatchObject({ title: "Uber to the airport", at: "08:00", to: "the airport" });
  });
  it("can be on a day of a trip with no dates yet", async () => {
    const t = await trip(), { id } = await t.robin.ok("POST", "/trips", { title: "Someday", name: "Robin", others: [], days: 3 });
    const made = await plan({ T: `/trips/${id}` }, t.robin, { day: null, draftDay: 1 });
    expect((await t.robin.ok("GET", `/trips/${id}`)).items.find((i: Item) => i.id === made)).toMatchObject({ draftDay: 1, day: null, title: "Uber to the airport" });
  });
  it("keeps somebody's place in it when they're taken off and put back", async () => {
    const t = await trip(), id = await add(t, t.pat, { who: [t.ids.pat, t.ids.lee] });
    await t.robin.ok("POST", `${t.T}/people/${t.ids.lee}/off`, { out: [] });
    expect(rides(await t.view(t.robin))[0]!.in).toEqual([t.ids.pat]);
    await t.pat.ok("PATCH", `${t.T}/items/${id}`, { at: "08:00", who: [t.ids.pat], whoWas: [t.ids.pat] });
    await t.robin.ok("POST", `${t.T}/people/${t.ids.lee}/back`, {});
    expect([...rides(await t.view(t.robin))[0]!.in].sort()).toEqual([t.ids.pat, t.ids.lee].sort());
  });
});

describe("where a ride goes", () => {
  const drop = async (t: Awaited<ReturnType<typeof trip>>, more: object) => {
    const made = await plan(t, t.robin, more);
    return (await t.view(t.pat)).items.find((i) => i.id === made)!.drop;
  };
  it("is the airport, the place they're staying, or the spot somebody picked", async () => {
    const t = await trip();
    await t.house({ title: "Harbor cottage", address: "12 Harbor Road, Gull Cove", lat: 45.1234, lng: -61.4321, checkIn: "2027-07-10", checkOut: "2027-07-17", booked: true });
    expect(await drop(t, {})).toMatchObject({ lat: expect.closeTo(43.68, 1), lng: expect.closeTo(-79.63, 1), name: expect.stringContaining("(YYZ)") });
    expect(await drop(t, { to: "Harbor cottage", place: "12 Harbor Road, Gull Cove" })).toEqual({ lat: 45.1234, lng: -61.4321, name: "12 Harbor Road, Gull Cove" });
    expect(await drop(t, { to: "the pier", place: "Pier 4", drop: { lat: 45.2, lng: -61.5 } })).toEqual({ lat: 45.2, lng: -61.5, name: "Pier 4" });
  });
  it("isn't guessed, and never goes by a rough area", async () => {
    const t = await trip();
    await t.house({ title: "Harbor cottage", spot: "rough", address: "Gull Cove", lat: 45.12, lng: -61.43, checkIn: "2027-07-10", checkOut: "2027-07-17", booked: true });
    expect(await drop(t, { to: "Harbor cottage", place: "Gull Cove" })).toBeUndefined();
    expect(await drop(t, { to: "the pier", place: "Pier 4" })).toBeUndefined();
    // Three capitals in an address aren't an airport.
    expect(await drop(t, { to: "the ABE building", place: "4 ABE Street" })).toBeUndefined();
  });
  it("goes with the words it was picked for", async () => {
    const t = await trip(), made = await plan(t, t.robin, { to: "the pier", place: "Pier 4", drop: { lat: 45.2, lng: -61.5 } });
    const now = async () => (await t.view(t.pat)).items.find((i) => i.id === made)!.drop;
    await t.robin.ok("PATCH", `${t.T}/items/${made}`, { at: "09:00" });
    expect(await now()).toBeDefined();
    await t.robin.ok("PATCH", `${t.T}/items/${made}`, { place: "Pier 9" });
    expect(await now()).toBeUndefined();
    expect((await t.robin.call("PATCH", `${t.T}/items/${made}`, { drop: { lat: 200, lng: 0 } })).status).toBe(400);
  });
});

describe("taxis the group added", () => {
  const COVE = { name: "Cove Taxi", phone: "902-555-0142", note: "Ask for a van" };
  it("can be added by anyone, and changed by whoever added it or a planner", async () => {
    const t = await trip(), made = await taxi(t, t.pat, COVE);
    expect((await t.view(t.lee)).taxis).toEqual([{ id: made, ...COVE, url: "", addedBy: t.ids.pat }]);
    expect((await t.lee.call("PATCH", `${t.T}/taxis/${made}`, { note: "x" })).status).toBe(403);
    expect((await t.lee.call("DELETE", `${t.T}/taxis/${made}`)).status).toBe(403);
    await t.robin.ok("PATCH", `${t.T}/taxis/${made}`, { note: "" });
    expect((await t.view(t.lee)).taxis![0]).toMatchObject({ name: "Cove Taxi", note: "" });
    await t.pat.ok("DELETE", `${t.T}/taxis/${made}`);
    expect((await t.view(t.lee)).taxis).toEqual([]);
  });
  it("refuses one that's there already, a name that says nothing and a number nobody can call", async () => {
    const t = await trip();
    await t.pat.ok("POST", `${t.T}/taxis`, COVE);
    const said = async (b: object) => (await t.lee.call("POST", `${t.T}/taxis`, b)).json.error;
    expect(await said({ name: "cove taxi" })).toBe("cove taxi is already on the list.");
    expect(await said({ name: "Taxi" })).toMatch(/Say which taxi/);
    expect(await said({ name: "Pier Cabs", phone: "call Sal" })).toMatch(/only have numbers/);
    expect(await said({ name: "Pier Cabs", url: "javascript:alert(1)" })).toMatch(/web link/);
  });
  it("keeps the rides planned with it when it's renamed, and when it's taken off", async () => {
    const t = await trip(), made = await taxi(t, t.pat, COVE);
    await t.pat.ok("POST", `${t.T}/items`, { ...RIDE, airline: "Cove Taxi" });
    await t.pat.ok("PATCH", `${t.T}/taxis/${made}`, { name: "Cove Cabs" });
    await t.pat.ok("DELETE", `${t.T}/taxis/${made}`);
    expect((await t.view(t.lee)).items.find((i) => i.kind === "taxi")!.title).toBe("Cove Cabs to the airport");
  });
});

describe("what people are told about a ride", () => {
  const people = [{ ...noor, name: "Noor" }, { ...kit, name: "Kit" }, { ...lou, name: "Lou" }];
  const as = (me: string, items: Item[]) => ({ id: "t", me, startsOn: "2027-07-10", endsOn: "2027-07-14", people, items, stays: [], cars: [], costs: [] }) as unknown as TripView;
  const told = (me: string, was: Item[], now: Item[]) => {
    const t = as(me, now);
    return changesBetween(statesOf(as(me, was)), statesOf(t)).map((c) => ({ ...c, by: "noor", at: "2027-07-01T12:00:00Z" }) as Change).filter((c) => affects(c, me, t)).map((c) => { const w = wordsOf(c, t, "2027-07-01")!; return [w.title, ...w.lines]; });
  };
  it("goes to the people in it", () => {
    expect(told("kit", [], [uber])).toEqual([["New on the plan: Uber to the airport", "Saturday, July 10 at 7:45 AM"]]);
    expect(told("noor", [], [uber])).toEqual([]);
    expect(told("kit", [uber], [{ ...uber, at: "08:00" }])).toEqual([["Uber to the airport comes at 8:00 AM", "It was at 7:45 AM"]]);
  });
  it("says when it's another one, and who's in it now", () => {
    expect(told("kit", [uber], [{ ...uber, title: "Lyft to the airport", airline: "Lyft" }])).toEqual([["Lyft to the airport", "Saturday, July 10 at 7:45 AM", "Before: Uber to the airport"]]);
    expect(told("lou", [{ ...uber, in: ["kit"] }], [uber])).toEqual([["You're in the Uber to the airport", "Saturday, July 10 at 7:45 AM", "In it now: Kit and Lou"]]);
    expect(told("kit", [{ ...uber, in: ["kit"] }], [uber])).toEqual([["Uber to the airport has other people in it", "Saturday, July 10 at 7:45 AM", "In it now: Kit and Lou"]]);
    expect(told("lou", [uber], [{ ...uber, in: ["kit"] }])).toEqual([["You aren't in the Uber to the airport anymore", "Saturday, July 10 at 7:45 AM", "In it now: Kit"]]);
  });
  it("isn't told again because it's booked, or because somebody isn't coming", async () => {
    expect(told("kit", [{ ...uber, book: true }], [uber])).toEqual([]);
    const t = await trip();
    await t.pat.ok("POST", `${t.T}/items`, { ...RIDE, who: [t.ids.pat, t.ids.lee] });
    t.clock.now = new Date(+t.clock.now + 60_000);
    await t.robin.ok("POST", `${t.T}/people/${t.ids.lee}/off`, { out: [] });
    expect((await t.view(t.pat)).changes!.map((c) => c.what)).toEqual(["person"]);
  });
});
