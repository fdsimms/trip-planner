import { describe, expect, it } from "vitest";
import { setup, trip } from "./helpers.ts";
import { travelParts } from "../../shared/rides.ts";
import { ownWay } from "../../shared/travel.ts";
import type { TripView } from "../../shared/types.ts";

type T = Awaited<ReturnType<typeof trip>>;
const add = async (t: T, facts: object) => { const had = new Set((await t.view(t.robin)).items.map((i) => i.id)); return ((await t.robin.ok("POST", `${t.T}/items`, facts)) as TripView).items.find((i) => !had.has(i.id))!.id; };
const fly = (t: T, title: string, day: string, at: string, until: string, more: object = {}) => add(t, { kind: "flight", title, day, at, until, ...more });
const says = (t: T, who: "robin" | "pat" | "lee", way: "there" | "home", how: string, more: object = {}) => t[who].ok("PUT", `${t.T}/travel/${t.ids[who]}`, { way, how, ...more });
/** What the page says, and that everything on the plan is on it once. */
const page = async (t: T, who: "robin" | "pat" | "lee" = "robin") => {
  const v = await t.view(t[who]), { parts, around } = travelParts(v, t.ids[who]);
  const once = [...parts.flatMap((p) => p.rides), ...around].flatMap((r) => (r.item ? [r.item.id] : []));
  expect(once.sort()).toEqual(v.items.filter((i) => i.day).filter((i) => !["do", "eat", "other"].includes(i.kind)).map((i) => i.id).sort());
  const ride = (r: (typeof around)[number]) => `${r.item?.title ?? r.car?.title ?? r.how}${r.item || !r.at ? "" : ` ${r.at}`}: ${r.people.map((p) => p.name).join(", ")}`;
  return { parts, about: Object.fromEntries(parts.map((p) => [p.title, [...p.rides.map(ride), ...(p.quiet.length ? [`? ${p.quiet.map((q) => q.name).join(", ")}`] : [])]])), around: around.map(ride) };
};

describe("the Travel page", () => {
  it("has each flight once, with who's on it", async () => {
    const t = await trip();
    await fly(t, "Fly in", "2027-07-10", "09:15", "12:40");
    await fly(t, "Fly home", "2027-07-17", "16:20", "19:45");
    expect(await page(t)).toMatchObject({ about: { "Getting there": ["Fly in: Robin, Pat, Lee"], "Going home": ["Fly home: Robin, Pat, Lee"] }, around: [] });
    // Someone coming another way isn't on it.
    await says(t, "pat", "there", "drive", { at: "18:00" });
    const { about, parts } = await page(t, "pat");
    expect(about["Getting there"]).toEqual(["Fly in: Robin, Lee", "drive 18:00: Pat"]);
    expect(parts.map((p) => p.another)).toEqual([undefined, "home"]);
  });
  it("knows a flight somebody has put in their own words", async () => {
    const t = await trip();
    await fly(t, "Fly in", "2027-07-10", "09:15", "12:40");
    await says(t, "pat", "there", "fly", { at: "12:40", note: "Pick me up" });
    await says(t, "lee", "there", "fly", { at: "15:05" });
    const { about, parts } = await page(t, "pat");
    expect(about["Getting there"]).toEqual(["Fly in: Robin, Pat", "fly 15:05: Lee"]);
    expect([parts[0]!.rides[0]!.notes, parts[0]!.another]).toEqual([[{ id: t.ids.pat, text: "Pick me up" }], "there"]);
  });
  it("puts people in one car together, whoever said the time", async () => {
    const t = await trip();
    const car = (await t.lee.ok("POST", `${t.T}/cars`, { title: "Lee's truck", driver: t.ids.lee, seats: 3 })).cars[0].id;
    await t.pat.ok("PUT", `${t.T}/cars/${car}/riding`, { riding: true });
    await says(t, "pat", "there", "ride");
    await says(t, "lee", "there", "drive", { at: "15:00" });
    expect((await page(t)).about["Getting there"]).toEqual(["Lee's truck 15:00: Lee, Pat", "? Robin"]);
    // Two times are two arrivals.
    await says(t, "pat", "there", "ride", { at: "17:00" });
    expect((await page(t)).about["Getting there"]).toEqual(["Lee's truck 15:00: Lee", "Lee's truck 17:00: Pat", "? Robin"]);
  });
  it("doesn't put someone in a van that its driver picks up after flying in", async () => {
    const t = await trip();
    const i = await fly(t, "Fly in", "2027-07-10", "09:15", "12:40");
    await t.robin.ok("PUT", `${t.T}/items/${i}/coming`, { coming: true });
    const van = (await t.robin.ok("POST", `${t.T}/cars`, { title: "The van", driver: t.ids.robin, seats: 7 })).cars[0].id;
    await t.pat.ok("PUT", `${t.T}/cars/${van}/riding`, { riding: true });
    for (const way of ["there", "home"] as const) await says(t, "pat", way, "drive", { at: "17:00" });
    // Robin hasn't said about going home, so they may well be in it together.
    expect((await page(t)).about).toEqual({ "Getting there": ["Fly in: Robin", "drive 17:00: Pat", "? Lee"], "Going home": ["The van 17:00: Pat", "? Robin, Lee"] });
    const v = await t.view(t.pat), pat = v.people.find((p) => p.id === v.me)!;
    expect([ownWay(v, pat, "there", "2027-07-10")!.how, ownWay(v, pat, "home", "2027-07-17")!.how]).toEqual(["Driving", "Riding with Robin"]);
  });
  it("doesn't guess between two at the same time", async () => {
    const t = await trip();
    const early = await fly(t, "Early", "2027-07-10", "09:00", "12:00");
    await fly(t, "Late", "2027-07-10", "10:00", "13:00");
    expect((await page(t)).about["Getting there"]).toEqual(["Early: ", "Late: ", "? Robin, Pat, Lee"]);
    await t.pat.ok("PUT", `${t.T}/items/${early}/coming`, { coming: true });
    expect((await page(t)).about["Getting there"]).toEqual(["Early: Pat", "Late: Robin, Lee"]);
  });
  it("keeps a connection together, and a night train after it apart", async () => {
    const t = await trip();
    await fly(t, "First", "2027-07-10", "06:00", "08:00");
    await fly(t, "Second", "2027-07-10", "09:00", "12:00");
    await add(t, { kind: "train", title: "Night train", day: "2027-07-10", at: "20:00", until: "07:00", daysLater: 1 });
    await add(t, { kind: "car", title: "Pick up the van", day: "2027-07-10", at: "13:00" });
    const { about, around } = await page(t);
    expect(about["Getting there"]).toEqual(["First: Robin, Pat, Lee", "Second: Robin, Pat, Lee"]);
    expect(around).toEqual(["Pick up the van: Robin, Pat, Lee", "Night train: Robin, Pat, Lee"]);
  });
  it("still has a flight nobody is on", async () => {
    const t = await trip();
    await fly(t, "Fly in", "2027-07-10", "09:15", "12:40");
    for (const who of ["robin", "pat", "lee"] as const) await says(t, who, "there", "drive", { at: "18:00" });
    expect((await page(t)).about["Getting there"]).toEqual(["Fly in: ", "drive 18:00: Robin, Pat, Lee"]);
  });
  it("says a day only once when everything is on it", async () => {
    const t = await trip();
    await fly(t, "Red-eye", "2027-07-10", "22:00", "06:30", { daysLater: 1 });
    expect((await page(t)).parts.map((p) => p.day)).toEqual(["2027-07-10", "2027-07-17"]);
    await says(t, "pat", "home", "bus", { day: "2027-07-14" });
    expect((await page(t)).parts[1]).toMatchObject({ day: "2027-07-14", quiet: [{ name: "Robin" }, { name: "Lee" }] });
    await says(t, "lee", "home", "bus", { day: "2027-07-15" });
    expect((await page(t)).parts[1]!.day).toBe("2027-07-17");
  });
  it("leaves out what's skipped, ideas and activities", async () => {
    const t = await trip();
    const i = await fly(t, "Fly in", "2027-07-10", "09:15", "12:40");
    await add(t, { kind: "do", title: "Boat ride", day: "2027-07-10" });
    await t.robin.ok("PATCH", `${t.T}/items/${i}`, { status: "skipped" });
    const v = await t.view(t.robin), { parts, around } = travelParts(v, t.ids.robin);
    expect([parts.flatMap((p) => p.rides), around]).toEqual([[], []]);
  });
});

describe("the Travel page with stops", () => {
  const stops = async () => {
    const t = await trip();
    for (const [name, firstDay, lastDay] of [["Port Ellis", "2027-07-10", "2027-07-11"], ["Gull Cove", "2027-07-12", "2027-07-14"], ["Seal Rock", "2027-07-15", "2027-07-17"]]) await t.robin.ok("POST", `${t.T}/stops`, { name, firstDay, lastDay });
    return t;
  };
  it("has each move under its own heading, and says when there's nothing for one", async () => {
    const t = await stops();
    await fly(t, "Fly in", "2027-07-10", "09:15", "12:40", { from: "Halifax", to: "Port Ellis" });
    await add(t, { kind: "drive", title: "Drive up", day: "2027-07-12", at: "10:00" });
    await fly(t, "Fly home", "2027-07-17", "16:20", "19:45", { from: "Seal Rock", to: "Halifax" });
    const all = ": Robin, Pat, Lee", { about, around, parts } = await page(t);
    expect(about).toEqual({ "Getting to Port Ellis": [`Fly in${all}`], "Port Ellis to Gull Cove": [`Drive up${all}`], "Gull Cove to Seal Rock": [], "Going home from Seal Rock": [`Fly home${all}`] });
    expect([around, parts.map((p) => p.way)]).toEqual([[], ["there", undefined, undefined, "home"]]);
  });
  it("puts someone who joins later at the stop they come to, and someone who leaves early with going home", async () => {
    const t = await stops();
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { arrives: "2027-07-12" });
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { leaves: "2027-07-12" });
    const [join, leave] = [await fly(t, "Pat's flight", "2027-07-12", "09:00", "11:00", { from: "Halifax", to: "Gull Cove" }), await fly(t, "Lee's flight", "2027-07-12", "15:00", "17:00", { from: "Port Ellis", to: "Halifax" })];
    for (const [who, i] of [["pat", join], ["lee", leave]] as const) await t[who].ok("PUT", `${t.T}/items/${i}/coming`, { coming: true });
    const { about, parts } = await page(t, "pat");
    expect(about).toEqual({ "Getting to Port Ellis": ["? Robin, Lee"], "Port Ellis to Gull Cove": ["Pat's flight: Pat"], "Gull Cove to Seal Rock": [], "Going home from Seal Rock": ["Lee's flight: Lee", "? Robin, Pat"] });
    expect(parts.map((p) => p.another)).toEqual([undefined, "there", undefined, undefined]);
  });
  it("puts a train on the first day with its own leg, not with getting there", async () => {
    const t = await trip();
    for (const [name, firstDay, lastDay] of [["Port Ellis", "2027-07-10", "2027-07-10"], ["Gull Cove", "2027-07-11", "2027-07-17"]]) await t.robin.ok("POST", `${t.T}/stops`, { name, firstDay, lastDay });
    await fly(t, "Fly in", "2027-07-10", "06:00", "08:00", { from: "Halifax", to: "Port Ellis" });
    await add(t, { kind: "train", title: "Train on", day: "2027-07-10", at: "18:00", until: "20:00", from: "Port Ellis", to: "Gull Cove" });
    const { about, parts } = await page(t);
    expect(parts.map((p) => p.another)).toEqual(["there", undefined, undefined]);
    expect(about["Getting to Port Ellis"]).toEqual(["Fly in: Robin, Pat, Lee"]);
    expect(about["Port Ellis to Gull Cove"]).toEqual(["Train on: Robin, Pat, Lee"]);
  });
});

describe("the Travel page before there are dates, and for one day", () => {
  it("goes by the draft's first and last day", async () => {
    const { browser } = setup(), robin = browser();
    const { id } = await robin.ok("POST", "/trips", { title: "The lake", name: "Robin", others: ["Pat"] }), T = `/trips/${id}`;
    for (const [title, draftDay] of [["In", 1], ["Over", 2], ["Out", 4]] as const) await robin.ok("POST", `${T}/items`, { kind: "flight", title, draftDay, at: "09:00", until: "11:00" });
    const v: TripView = await robin.ok("GET", T), pat = v.people[1]!.id;
    const { parts, around } = travelParts((await robin.ok("PUT", `${T}/travel/${pat}`, { way: "there", how: "drive" })) as TripView, v.me);
    const said = (r: (typeof around)[number]) => [r.item?.title ?? r.how, r.people.map((p) => p.name)];
    expect(parts.map((p) => [p.title, p.day, p.rides.map(said), p.quiet])).toEqual([["Getting there", null, [["drive", ["Pat"]], ["In", ["Robin"]]], []], ["Going home", null, [["Out", ["Robin", "Pat"]]], []]]);
    expect(around.map(said)).toEqual([["Over", ["Robin", "Pat"]]]);
  });
  it("doesn't ask people on a day trip's train how they're coming", async () => {
    const t = await trip();
    await t.robin.ok("PATCH", t.T, { startsOn: "2027-07-10", endsOn: "2027-07-10" });
    const i = await add(t, { kind: "train", title: "Train", day: "2027-07-10", at: "09:00", until: "10:00" });
    expect(await page(t)).toMatchObject({ about: {}, around: ["Train: Robin, Pat, Lee"] });
    await t.lee.ok("PUT", `${t.T}/items/${i}/coming`, { coming: false });
    expect((await page(t)).about).toEqual({ "Getting there": ["? Lee"], "Going home": ["? Lee"] });
  });
});
