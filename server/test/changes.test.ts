import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { type AllChanges, type Change, fold, movedPlace, same } from "../../shared/changes.ts";
import { agoText, byLine, groupLines, groupText, wasText, wordsOf } from "../../shared/changeWords.ts";
import type { Browser } from "./helpers.ts";

/** A trip where the clock moves on between presses, and everyone has seen what's there so far. */
async function going() {
  const t = await trip();
  const later = (minutes = 1) => { t.clock.now = new Date(t.clock.now.getTime() + minutes * 60_000); };
  const did = async (b: Browser, method: string, path: string, body?: object) => { later(); return b.ok(method, `${t.T}${path}`, body); };
  const item = async (body: object, b = t.robin) => { const before = new Set((await t.view(b)).items.map((i) => i.id)); const v = await did(b, "POST", "/items", { kind: "do", title: "Boat ride", day: "2027-07-11", at: "10:00", ...body }); return v.items.find((i: { id: string }) => !before.has(i.id)).id as string; };
  const seen = async (...who: Browser[]) => { later(); for (const b of who.length ? who : [t.robin, t.pat, t.lee]) await b.ok("PUT", `${t.T}/news/seen`, { thing: "all", upTo: t.clock.now.toISOString() }); };
  const says = async (b: Browser) => { const v = await t.view(b); return v.changes!.map((c) => { const w = wordsOf(c, v, "2027-03-01")!; return [w.title, ...w.lines, byLine(c, w.did, v)]; }); };
  const all = (b: Browser): Promise<AllChanges> => b.ok("GET", `${t.T}/changes`);
  const text = async () => { const v = await t.view(t.robin), a = await all(t.robin); return groupLines(v, a.changes, a.told, "2027-03-01"); };
  await seen();
  return { ...t, later, did, item, seen, says, all, text };
}

it("says who has a job now, to them and the planners", async () => {
  const t = await going(), { pat, lee } = t.ids;
  const id = (await t.did(t.robin, "POST", "/jobs", { title: "Ask about parking", who: pat, day: "2027-06-01" })).jobs[0].id, put = (b: Browser, body: object) => t.did(b, "PATCH", `/jobs/${id}`, body);
  expect(await t.says(t.pat)).toEqual([["Your job: Ask about parking", "By Tuesday, June 1", "Robin gave it to you"]]);
  expect([await t.says(t.lee), await t.says(t.robin), await t.text()]).toEqual([[], [], []]);
  await t.seen();
  await put(t.robin, { day: "2027-06-03" });
  expect(await t.says(t.pat)).toEqual([["Ask about parking", "Now: By Thursday, June 3", "Before: By Tuesday, June 1", "Robin changed it"]]);
  await t.seen();
  await put(t.pat, { who: null, cant: "I'm away" });
  expect(await t.says(t.robin)).toEqual([["Nobody is doing this: Ask about parking", "Pat was", "Pat gave it back"]]);
  await t.seen();
  await put(t.lee, { who: lee });
  expect([await t.says(t.robin), await t.says(t.pat)]).toEqual([[["Lee is doing this: Ask about parking", "Lee took it"]], []]);
  await t.seen();
  await t.did(t.lee, "PUT", `/jobs/${id}/done`, { done: true });
  expect(await t.says(t.robin)).toEqual([["Done: Ask about parking", "Lee did it"]]);
  await t.seen();
  await t.did(t.robin, "PUT", `/jobs/${id}/done`, { done: false });
  await t.did(t.robin, "DELETE", `/jobs/${id}`);
  expect(await t.says(t.lee)).toEqual([["Job removed: Ask about parking", "It was yours", "Robin took it off"]]);
});

it("says who added something new, not who changed it since", async () => {
  const t = await going(), { pat } = t.ids, walk = await t.item({ title: "Harbor walk" });
  await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { planner: true });
  await t.did(t.pat, "PATCH", `/items/${walk}`, { at: "11:00" });
  await t.did(t.pat, "POST", "/jobs", { title: "Get firewood" });
  await t.did(t.robin, "PATCH", `/jobs/${(await t.view(t.robin)).jobs![0].id}`, { who: t.ids.lee });
  const v = await t.view(t.lee);
  expect((await t.says(t.lee)).map((w) => [w[0], w.at(-1)])).toEqual([["Your job: Get firewood", "Robin gave it to you"], ["New on the plan: Harbor walk", "Robin added it"]]);
  // On the What changed page, where what somebody did themselves is there too.
  await t.did(t.lee, "PATCH", `/jobs/${v.jobs![0].id}`, { who: null });
  const page = fold((await t.all(t.robin)).changes), r = await t.view(t.robin), say = (what: string) => page.filter((c) => c.what === what).map((c) => { const w = wordsOf(c, r, "2027-03-01")!; return [w.title, ...w.lines, byLine(c, w.did, r)]; });
  expect(say("job")).toEqual([["New job: Get firewood", "Nobody is doing it yet", "Lee changed it"]]);
  await t.did(t.pat, "PATCH", `/jobs/${v.jobs![0].id}`, { who: pat });
  expect((await t.all(t.pat)).changes.filter((c) => c.what === "job").slice(-1).map((c) => { const w = wordsOf(c, { ...v, me: pat }, "2027-03-01")!; return [w.title, w.did]; })).toEqual([["Your job: Get firewood", "took it"]]);
});

it("says when somebody booked what they were down for, or can't", async () => {
  const t = await going(), { pat } = t.ids, ferry = await t.item({ title: "Ferry", book: true });
  await t.seen();
  const put = (b: Browser, body: object) => t.did(b, "PUT", `/items/${ferry}/booker`, body);
  await put(t.robin, { person: pat });
  expect([await t.says(t.pat), await t.says(t.lee)]).toEqual([[["You're booking Ferry", "Robin put you down for it"]], []]);
  await t.seen();
  await put(t.pat, { person: null, cant: "" });
  expect(await t.says(t.robin)).toEqual([["Nobody is booking Ferry", "Pat was", "Pat gave it back"]]);
  await put(t.robin, { person: pat });
  await t.seen();
  await t.did(t.pat, "PUT", `/items/${ferry}/booked`, { confirmation: "HM-1" });
  expect(await t.says(t.robin)).toEqual([["Ferry is booked", "Pat booked it"]]);
});

it("doesn't repeat what somebody was doing when they aren't coming", async () => {
  const t = await going(), { pat } = t.ids, ferry = await t.item({ title: "Ferry", book: true });
  await t.did(t.robin, "PUT", `/items/${ferry}/booker`, { person: pat });
  await t.did(t.robin, "POST", "/jobs", { title: "Ask about parking", who: pat });
  await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { planner: true });
  await t.seen();
  await t.did(t.robin, "POST", `/people/${pat}/off`, {});
  expect((await t.says(t.lee)).map(([title]) => title)).toEqual(["Pat isn't coming anymore"]);
});

it("says when money came back", async () => {
  const t = await going(), { robin, pat, lee } = t.ids;
  await t.did(t.robin, "POST", "/costs", { title: "The ferry", cents: -9000, currency: "CAD", paidBy: robin, split: [robin, pat, lee] });
  expect(await t.says(t.pat)).toEqual([["Money back: The ferry", "Your part is $30", "Robin added it"]]);
});

it("says who shares money now, once, to the people it's about and planners", async () => {
  const t = await going(), { pat, lee } = t.ids;
  await t.did(t.pat, "PUT", "/purse", { with: [lee] });
  expect(await t.says(t.lee)).toEqual([["You and Pat share money now", "What you owe is added together", "Pat said so"]]);
  expect(await t.says(t.robin)).toEqual([["Pat and Lee share money now", "What they owe is added together", "Pat said so"]]);
  expect(await t.text()).toEqual([]);
  await t.seen();
  await t.did(t.robin, "PUT", "/purse", { person: pat, with: [lee, t.ids.robin] });
  expect(await t.says(t.lee)).toEqual([["You, Robin and Pat share money now", "Before: You and Pat", "Robin said so"]]);
  await t.seen();
  await t.did(t.pat, "PUT", "/purse", { with: [] });
  expect(await t.says(t.lee)).toEqual([["You and Robin share money now", "Before: You, Robin and Pat", "Pat said so"]]);
  await t.did(t.lee, "PUT", "/purse", { with: [] });
  expect(await t.says(t.robin)).toEqual([["You, Pat and Lee don't share money anymore", "Lee said so"]]);
});

it("says a pet is coming, or isn't anymore, once and to everyone", async () => {
  const t = await going(), { pat, lee } = t.ids;
  const dog = (await t.did(t.pat, "POST", "/pets", { name: "Biscuit", kind: "dog", people: [pat, lee] })).pets[0].id;
  expect(await t.says(t.lee)).toEqual([["Biscuit is coming", "A dog", "With you and Pat", "Pat added Biscuit"]]);
  expect(await t.says(t.robin)).toEqual([["Biscuit is coming", "A dog", "With Pat and Lee", "Pat added Biscuit"]]);
  expect(await t.says(t.pat)).toEqual([]);
  await t.seen();
  // What it's called, who else is bringing it and whether it's a good dog aren't news.
  await t.did(t.pat, "PATCH", `/pets/${dog}`, { name: "Rex", people: [pat], weight: { amount: 45, unit: "lb" } });
  await t.did(t.pat, "PUT", `/pets/${dog}/good`, { good: true });
  expect(await t.says(t.robin)).toEqual([]);
  // It goes with its person, which is said about them.
  await t.did(t.robin, "DELETE", `/people/${pat}`);
  expect((await t.says(t.lee)).map(([title]) => title)).toEqual(["Pat isn't coming anymore"]);
  await t.did(t.robin, "POST", `/people/${pat}/back`, {});
  await t.seen();
  await t.did(t.robin, "DELETE", `/pets/${dog}`);
  expect(await t.says(t.lee)).toEqual([["Rex isn't coming anymore", "A dog", "Robin took Rex off"]]);
});

describe("what's new to someone", () => {
  it("is where a thing is now, and where it was when they last looked", async () => {
    const t = await going(), boat = await t.item({});
    expect(await t.says(t.pat)).toEqual([["New on the plan: Boat ride", "Sunday, July 11 at 10:00 AM", "Robin added it"]]);
    expect(await t.says(t.robin)).toEqual([]);
    await t.seen();
    await t.did(t.robin, "PATCH", `/items/${boat}`, { at: "12:00" });
    await t.did(t.robin, "PATCH", `/items/${boat}`, { at: "14:00" });
    expect(await t.says(t.pat)).toEqual([["Boat ride is at 2:00 PM", "It was at 10:00 AM", "Robin changed it"]]);
    expect(wasText((await t.view(t.pat)).changes, boat)).toBe("Was at 10:00 AM");
    await t.did(t.robin, "PATCH", `/items/${boat}`, { day: "2027-07-13" });
    expect(await t.says(t.pat)).toEqual([["Boat ride is on Tuesday, July 13 at 2:00 PM", "It was on Sunday, July 11 at 10:00 AM", "Robin moved it"]]);
    // Changed back, so there's nothing to hear.
    await t.did(t.robin, "PATCH", `/items/${boat}`, { day: "2027-07-11", at: "10:00" });
    expect(await t.says(t.pat)).toEqual([]);
  });

  it("goes away once it's been looked at, one at a time or all at once", async () => {
    const t = await going(), [boat, golf] = [await t.item({}), await t.item({ title: "Golf", day: "2027-07-12" })];
    const [first] = (await t.view(t.pat)).changes!.filter((c) => c.id === boat);
    await t.pat.ok("PUT", `${t.T}/news/seen`, { thing: boat, upTo: first.at });
    expect((await t.view(t.pat)).changes!.map((c) => c.id)).toEqual([golf]);
    expect((await t.view(t.lee)).changes).toHaveLength(2);
    await t.lee.ok("PUT", `${t.T}/news/seen`, { things: [boat, golf], upTo: t.clock.now.toISOString() });
    expect((await t.view(t.lee)).changes).toEqual([]);
    await t.seen(t.pat);
    await t.did(t.robin, "DELETE", `/items/${golf}`);
    expect(await t.says(t.pat)).toEqual([["Golf is off the plan", "It was on Monday, July 12 at 10:00 AM", "Robin took it off"]]);
  });

  it("isn't what they changed themselves, or anything from before that", async () => {
    const t = await going();
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: true });
    const boat = await t.item({});
    await t.did(t.pat, "PATCH", `/items/${boat}`, { at: "15:00" });
    expect(await t.says(t.pat)).toEqual([]);
    expect(await t.says(t.robin)).toEqual([["Boat ride is at 3:00 PM", "It was at 10:00 AM", "Pat changed it"]]);
    await t.did(t.robin, "PATCH", `/items/${boat}`, { at: "16:00" });
    expect(await t.says(t.pat)).toEqual([["Boat ride is at 4:00 PM", "It was at 3:00 PM", "Robin changed it"]]);
  });

  it("starts from when they first opened the trip", async () => {
    const t = await going();
    await t.robin.ok("POST", `${t.T}/people`, { name: "Sam" });
    await t.item({});
    t.later();
    const sam = t.browser();
    await sam.ok("POST", "/enter", { token: (await t.view(t.robin)).people.find((p) => p.name === "Sam")!.token });
    expect((await t.view(sam)).changes).toEqual([]);
    // Somebody new isn't a change to anyone's plans, and one who was added by mistake comes to nothing.
    await t.did(t.robin, "POST", "/people", { name: "Smaantha" });
    await t.did(t.robin, "DELETE", `/people/${(await t.view(t.robin)).people.find((p) => p.name === "Smaantha")!.id}`);
    expect(await t.says(sam)).toEqual([]);
  });

  it("leaves out a better name, a note, an end time and a place written another way", async () => {
    const t = await going(), boat = await t.item({ place: "The wharf" });
    await t.seen();
    await t.did(t.robin, "PATCH", `/items/${boat}`, { title: "The boat ride", note: "Bring a coat", until: "12:00", place: "The Wharf, Gull Cove" });
    await t.did(t.robin, "POST", "/items", { kind: "do", title: "Kayaks" });
    expect(await t.says(t.pat)).toEqual([]);
    await t.did(t.robin, "PATCH", `/items/${boat}`, { place: "Harbor Street" });
    expect(await t.says(t.pat)).toEqual([["The boat ride is somewhere else now", "Now: Harbor Street", "Before: The Wharf, Gull Cove", "Robin changed it"]]);
    expect([movedPlace("", "The wharf"), movedPlace("The wharf", "the Wharf."), movedPlace("The wharf", "The marina")]).toEqual([false, false, true]);
  });

  it("says when something is skipped, and when it's back on", async () => {
    const t = await going(), boat = await t.item({});
    await t.seen();
    await t.did(t.robin, "PATCH", `/items/${boat}`, { status: "skipped" });
    expect(await t.says(t.pat)).toEqual([["Boat ride is skipped", "It was on Sunday, July 11 at 10:00 AM", "Robin skipped it"]]);
    await t.seen();
    // Nobody's going, so its time isn't news.
    await t.did(t.robin, "PATCH", `/items/${boat}`, { at: "11:00" });
    expect(await t.says(t.pat)).toEqual([]);
    await t.did(t.robin, "PATCH", `/items/${boat}`, { status: "firm" });
    expect(await t.says(t.pat)).toEqual([["Boat ride is back on", "Sunday, July 11 at 11:00 AM", "Robin put it back on"]]);
  });
});

describe("whom a change is for", () => {
  it("is whoever has it on their own day, and planners", async () => {
    const t = await going(), golf = await t.item({ title: "Golf" });
    await t.did(t.lee, "PUT", `/items/${golf}/coming`, { coming: false });
    await t.did(t.robin, "PATCH", `/people/${t.ids.pat}`, { planner: true });
    await t.seen();
    await t.did(t.robin, "PATCH", `/items/${golf}`, { at: "08:00" });
    expect(await t.says(t.lee)).toEqual([]);
    expect(await t.says(t.pat)).toHaveLength(1);
    expect((await t.all(t.lee)).changes.at(-1)).toMatchObject({ what: "item", id: golf });
  });

  it("is whoever's room it is", async () => {
    const t = await going();
    t.later();
    const id = await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17" });
    const put = async (den: string, loft: string) => { const old = (await t.stay(t.robin, id)).rooms; await t.did(t.robin, "PATCH", `/stays/${id}`, { rooms: ["Den", "Loft"].map((name, n) => ({ ...(old[n] ?? { bed: "Queen", steps: 0, shower: "shared" }), name, people: [[den, loft][n]] })) }); };
    await put(t.ids.pat, t.ids.lee);
    expect(await t.says(t.pat)).toEqual([["Your room is picked", "Den", "Robin picked it"], ["Blue house is booked", "Robin added it"]]);
    await t.seen();
    await put(t.ids.robin, t.ids.pat);
    expect(await t.says(t.pat)).toEqual([["Your room changed", "Now: Loft", "Before: Den", "Robin changed it"]]);
    expect(await t.says(t.lee)).toEqual([["You don't have a room now", "Before: Loft", "Robin changed it"]]);
    // The place not being booked anymore is the news, and not each room at it.
    await t.did(t.robin, "PATCH", `/stays/${id}`, { booked: false });
    expect(await t.says(t.pat)).toEqual([["Blue house isn't booked anymore", "Robin changed it"]]);
  });

  it("is whoever drives or rides", async () => {
    const t = await going();
    await t.did(t.pat, "POST", "/cars", { title: "Pat's car", driver: t.ids.pat, seats: 4 });
    const car = (await t.view(t.pat)).cars[0].id;
    expect(await t.says(t.robin)).toEqual([["Pat is driving", "3 seats are free", "Pat added it"]]);
    expect(await t.says(t.lee)).toEqual([]);
    await t.did(t.lee, "PUT", `/cars/${car}/riding`, { riding: true });
    expect(await t.says(t.pat)).toEqual([["Lee is riding with you", "Lee added it"]]);
    await t.seen();
    await t.did(t.robin, "PATCH", `/cars/${car}`, { driver: t.ids.robin });
    expect(await t.says(t.lee)).toEqual([["Robin is driving", "Pat's car", "Pat was driving", "Robin changed it"]]);
    await t.did(t.robin, "DELETE", `/cars/${car}`);
    expect(await t.says(t.lee)).toEqual([["Car removed: Pat's car", "Pat was driving", "Robin took it off"]]);
  });

  it("is whoever has a part in a cost", async () => {
    const t = await going(), { robin, pat, lee } = t.ids;
    await t.did(t.robin, "POST", "/costs", { title: "Ferry tickets", cents: 9000, currency: "CAD", paidBy: robin, split: [robin, pat] });
    const id = (await t.view(t.robin)).costs[0].id;
    expect(await t.says(t.pat)).toEqual([["New cost: Ferry tickets", "Your part is $45", "Robin added it"]]);
    expect(await t.says(t.lee)).toEqual([]);
    await t.did(t.robin, "PATCH", `/costs/${id}`, { cents: 9000, split: [robin, pat, lee], title: "Ferry" });
    expect(await t.says(t.pat)).toEqual([["New cost: Ferry", "Your part is $30", "Robin added it"]]);
    await t.seen();
    await t.did(t.robin, "PATCH", `/costs/${id}`, { split: [robin, pat] });
    expect(await t.says(t.pat)).toEqual([["Ferry changed", "Your part is $45", "It was $30", "Robin changed it"]]);
    expect(await t.says(t.lee)).toEqual([["Ferry changed", "You don't have a part in it now", "It was $30", "Robin changed it"]]);
    await t.did(t.pat, "POST", "/costs", { title: "Paid back", cents: 4500, currency: "CAD", paidBy: pat, split: [robin], payback: true });
    expect(await t.says(t.robin)).toEqual([["Pat paid you back", "$45", "Pat added it"]]);
  });
});

describe("changes that bring others with them", () => {
  it("says the dates moved, and not everything on them", async () => {
    const t = await going();
    await t.item({}); await t.item({ title: "Golf", day: "2027-07-16" });
    await t.seen();
    await t.did(t.robin, "PATCH", "", { startsOn: "2027-07-12", endsOn: "2027-07-19" });
    expect(await t.says(t.pat)).toEqual([["The trip is July 12 to 19", "It was July 10 to 17", "1 thing on the plan went back to the ideas", "Robin changed the dates"]]);
  });

  it("says someone isn't coming, and not their bed and their seat", async () => {
    const t = await going(), { pat, robin, lee } = t.ids;
    const id = await t.house({ booked: true });
    await t.did(t.robin, "PATCH", `/stays/${id}`, { rooms: [{ name: "Den", bed: "Queen", steps: 0, shower: "shared", people: [pat] }] });
    await t.did(t.lee, "POST", "/cars", { title: "Lee's car", driver: lee, seats: 4 });
    await t.did(t.pat, "PUT", `/cars/${(await t.view(t.pat)).cars[0].id}/riding`, { riding: true });
    await t.did(t.robin, "POST", "/costs", { title: "Deposit", cents: 9000, currency: "CAD", paidBy: robin, split: [robin, pat, lee] });
    await t.seen();
    await t.did(t.robin, "POST", `/people/${pat}/off`, { out: [(await t.view(t.robin)).costs[0].id] });
    expect(await t.says(t.lee)).toEqual([["Pat isn't coming anymore", "Robin took Pat off"], ["Deposit changed", "Your part is $45", "It was $30", "Robin changed it"]]);
    // Someone who isn't coming is told nothing about the trip.
    expect((await t.view(t.pat)).changes).toBeUndefined();
    expect((await t.pat.call("GET", `${t.T}/changes`)).status).toBe(403);
    await t.seen(t.lee);
    await t.did(t.robin, "POST", `/people/${pat}/back`, {});
    expect(await t.says(t.lee)).toEqual([["Pat is coming after all", "Robin put Pat back"]]);
    // It's as it was when Pat last looked, but for the cost.
    expect(await t.says(t.pat)).toEqual([["Deposit changed", "You don't have a part in it now", "It was $30", "Robin changed it"]]);
  });

  it("isn't written down when the change itself is refused", async () => {
    const t = await going(), boat = await t.item({});
    const before = (await t.all(t.robin)).changes.length;
    expect((await t.robin.call("PATCH", `${t.T}/items/${boat}`, { at: "99:00" })).status).toBe(400);
    expect((await t.all(t.robin)).changes).toHaveLength(before);
  });
});

describe("the text to the group", () => {
  it("has what's for everyone, since the last one", async () => {
    const t = await going(), boat = await t.item({}), golf = await t.item({ title: "Golf", day: "2027-07-12" });
    const house = await t.house({ booked: true, shown: false });
    for (const b of [t.pat, t.lee]) await t.did(b, "PUT", `/items/${golf}/coming`, { coming: false });
    expect(await t.text()).toEqual(["New on the plan: Boat ride, on Sunday, July 11 at 10:00 AM."]);
    expect((await t.pat.call("PUT", `${t.T}/changes/told`, { upTo: "x" })).status).toBe(403);
    expect((await t.robin.call("PUT", `${t.T}/changes/told`, { upTo: "x" })).status).toBe(400);
    const sent = (await t.all(t.robin)).changes.at(-1)!.at;
    t.later();
    await t.robin.ok("PUT", `${t.T}/changes/told`, { upTo: sent });
    expect(await t.text()).toEqual([]);
    expect((await t.all(t.pat)).told).toBeNull();
    await t.did(t.robin, "PATCH", `/items/${boat}`, { at: "14:00" });
    await t.did(t.robin, "PATCH", `/stays/${house}`, { shown: true });
    await t.did(t.robin, "POST", "/costs", { title: "Deposit", cents: 9000, currency: "CAD", paidBy: t.ids.robin, split: [t.ids.pat] });
    expect(await t.text()).toEqual(["Blue house is booked.", "Boat ride is at 2:00 PM on Sunday, July 11. It was at 10:00 AM."]);
  });

  it("starts from this last week the first time, and says how many more there are", async () => {
    const t = await going();
    await t.item({ title: "Old news" });
    t.later(9 * 24 * 60);
    await t.item({});
    const v = await t.view(t.robin), a = await t.all(t.robin);
    expect(groupLines(v, a.changes, null, "2027-03-10")).toEqual(["New on the plan: Boat ride, on Sunday, July 11 at 10:00 AM."]);
    expect(groupText(["One.", "Two."], "https://trips.example.com/#/g/abc")).toBe("Hi everyone! Here's what changed on our trip.\n\nOne.\n\nTwo.\n\nIt's all here: https://trips.example.com/#/g/abc");
    expect(groupText(Array.from({ length: 20 }, () => "One.")).split("\n\n").at(-1)).toBe("8 more things changed.");
  });
});

describe("the rules by themselves", () => {
  it("folds rows of one thing into one", () => {
    const at = (n: number) => `2027-03-01T10:0${n}:00.000Z`, cost = (cents: number) => ({ title: "Gas", cents, currency: "CAD" as const, paidBy: "a", split: ["a", "b"], amounts: {}, payback: false });
    const row = (n: number, before: number | null, after: number | null, by = "a"): Change => ({ what: "cost", id: "c", who: null, before: before == null ? null : cost(before), after: after == null ? null : cost(after), by, at: at(n) });
    expect(fold([row(1, 100, 200), row(2, 200, 300, "b")])).toMatchObject([{ before: { cents: 100 }, after: { cents: 300 }, by: "b", at: at(2) }]);
    // Added and taken off again before anyone looked.
    expect(fold([row(1, null, 200), row(2, 200, null)])).toEqual([]);
    expect(same("cost", cost(100), { ...cost(100), title: "Gas money" })).toBe(true);
  });
  it("says how long ago in words", () => {
    const at = (day: number) => new Date(2027, 2, day, 9).toISOString();
    expect([10, 9, 5, 4, 1].map((d) => agoText(at(d), "2027-03-10"))).toEqual(["today", "yesterday", "on Friday", "on Thursday", "on March 1"]);
  });
});

describe("the email when someone isn't coming", () => {
  it("goes to each planner once, unless they've turned it off", async () => {
    const t = await going();
    t.db.prepare("INSERT INTO accounts (id, email, created_at) VALUES ('a', 'robin@example.com', '')").run();
    t.db.prepare("UPDATE people SET account_id = 'a' WHERE id = ?").run(t.ids.robin);
    await t.did(t.pat, "PUT", "/leaving", { leaving: "I'm <b>sorry</b>" });
    expect(t.mail.map((m) => [m.to, m.subject])).toEqual([["robin@example.com", "Pat isn't coming anymore (The coast)"]]);
    expect(t.mail[0].text).toContain("“I'm <b>sorry</b>”");
    expect(t.mail[0].html).not.toContain("<b>sorry");
    expect(t.mail[0].text).toContain(`/#/t/${t.id}/people`);
    // A better note isn't saying it again.
    await t.did(t.pat, "PUT", "/leaving", { leaving: "Sorry, everyone" });
    await t.did(t.pat, "PUT", "/leaving", { leaving: null });
    expect(t.mail).toHaveLength(1);
    await t.did(t.robin, "PATCH", `/people/${t.ids.robin}`, { alerts: false });
    await t.did(t.lee, "PUT", "/leaving", { leaving: "" });
    expect(t.mail).toHaveLength(1);
  });
});
