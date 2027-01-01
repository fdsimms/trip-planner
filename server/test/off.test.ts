import { describe, expect, it } from "vitest";
import { settleUp, shares } from "../../shared/costs.ts";
import { afterTheyGo, costsFor, noDriver, nobodyBrings, othersPay, ownLines, ownSums, whatElse, without } from "../../shared/off.ts";
import type { Cost, TripView } from "../../shared/types.ts";
import { type Browser, trip } from "./helpers.ts";

const cost = (paidBy: string, cents: number, split: string[], more: Partial<Cost> = {}): Cost => ({ id: `${paidBy}${cents}`, title: "It", cents, currency: "CAD", paidBy, split, amounts: {}, payback: false, addedBy: paidBy, ...more });
const names = (id: string) => id[0].toUpperCase() + id.slice(1);
const ben = { id: "ben", name: "Ben" };

describe("what someone who isn't coming still pays for", () => {
  it("asks about each cost they have a part in, and not what's only theirs", () => {
    const all = [cost("nora", 600, ["nora", "ben"]), cost("ben", 500, ["ben"]), cost("nora", 400, ["ben"]), cost("ben", 300, ["nora"], { payback: true }), cost("nora", 200, ["nora"])];
    expect(costsFor(all, "ben").map((c) => c.cents)).toEqual([600, 400]);
  });
  it("splits their part between the others, and leaves the total alone", () => {
    const sum = (c: Cost) => [...shares(c).values()].reduce((a, b) => a + b, 0);
    const even = cost("nora", 60000, ["nora", "ruth", "gus", "ben"]);
    expect(shares(without(even, "ben")).get("ruth")).toBe(20000);
    // Whoever has nothing typed takes it.
    const some = without(cost("nora", 10000, ["nora", "ruth", "ben"], { amounts: { ben: 4000, ruth: 1000 } }), "ben");
    expect([some.amounts, shares(some).get("nora")]).toEqual([{ ruth: 1000 }, 9000]);
    // With an amount typed for everybody, it goes on top of each.
    const typed = without(cost("nora", 10000, ["nora", "ruth", "ben"], { amounts: { nora: 5000, ruth: 2000, ben: 3000 } }), "ben");
    expect([typed.amounts, sum(typed)]).toEqual([{ nora: 6500, ruth: 3500 }, 10000]);
    const yen = without(cost("nora", 100000, ["nora", "ruth", "gus", "ben"], { currency: "JPY", amounts: { nora: 30000, ruth: 30000, gus: 30000, ben: 10000 } }), "ben");
    expect([sum(yen), Object.values(yen.amounts).every((n) => n % 100 === 0)]).toEqual([100000, true]);
    // Only for them: whoever paid isn't owed for it.
    expect(settleUp([without(cost("nora", 4000, ["ben"]), "ben")], {})).toEqual([]);
    expect(without(even, "ivy")).toBe(even);
  });
  it("says what that means for the others", () => {
    const says = (c: Cost, you = "nora") => othersPay(c, ben, you, names);
    expect(says(cost("ben", 6000, ["nora", "ruth", "gus", "pete", "ivy", "ben"]))).toBe("The other 5 pay $12 each");
    expect(says(cost("nora", 4000, ["ben"]))).toBe("Nobody pays you back for this");
    expect(says(cost("ruth", 4000, ["ben"]))).toBe("Nobody pays Ruth back for this");
    expect(says(cost("nora", 4000, ["nora", "ben"]))).toBe("You pay $40");
    expect(says(cost("nora", 4000, ["ruth", "ben"]))).toBe("Ruth pays $40");
    expect(says(cost("nora", 10000, ["nora", "ruth", "ben"], { amounts: { nora: 5000, ruth: 2000, ben: 3000 } }))).toBe("The other 2 split Ben's $30");
  });
  it("adds up to what they owe, with what they've paid", () => {
    const six = ["nora", "ruth", "gus", "pete", "ivy", "ben"];
    const all = [cost("ben", 6000, six.slice(0, 5)), cost("ruth", 24000, six), cost("nora", 60000, six)];
    expect(ownSums(all, "ben")).toEqual([{ currency: "CAD", part: 14000, paid: 6000, left: 8000 }]);
    expect(settleUp(all, {}).filter((o) => o.from === "ben").reduce((n, o) => n + o.cents, 0)).toBe(8000);
    expect(ownLines(all, "ben").map((l) => [l.kind, l.cents])).toEqual([["part", 10000], ["part", 4000], ["paid", -6000]]);
    const back = cost("ben", 8000, ["ruth"], { payback: true });
    expect(ownLines([back, ...all], "ben").at(-1)).toMatchObject({ kind: "back", who: "ruth", cents: -8000 });
    expect(ownLines([back], "ruth")).toMatchObject([{ kind: "got", who: "ben", cents: 8000 }]);
    expect(ownSums([back, ...all, cost("nora", 1000, ["ben"], { currency: "USD" })], "ben").map((s) => [s.currency, s.left])).toEqual([["USD", 1000], ["CAD", 0]]);
  });
});

/** Pat drives, brings the cooler, has a room, and shares two costs. */
async function full() {
  const t = await trip(), { robin, pat, lee } = t.ids;
  const stayId = await t.house({ checkIn: "2027-07-10", checkOut: "2027-07-17", totalCents: 210000, currency: "CAD", booked: true });
  await t.robin.ok("PATCH", `${t.T}/stays/${stayId}`, { rooms: [{ name: "The loft", bed: "Queen", steps: 12, shower: "shared", people: [pat] }, { name: "Front room", bed: "Queen", steps: 0, shower: "shared", people: [robin, lee] }] });
  await t.robin.ok("POST", `${t.T}/cars`, { title: "Pat's car", driver: pat, seats: 3 });
  const car = (await t.view(t.robin)).cars[0].id;
  await t.robin.ok("PUT", `${t.T}/cars/${car}/riding`, { person: lee, riding: true });
  await t.pat.ok("POST", `${t.T}/packing`, { title: "the big cooler" });
  const cooler = (await t.view(t.robin)).packing[0].id;
  await t.pat.ok("PATCH", `${t.T}/packing/${cooler}`, { bring: true });
  const all = [robin, pat, lee];
  await t.robin.ok("POST", `${t.T}/costs`, { title: "Deposit", cents: 60000, currency: "CAD", paidBy: robin, split: all });
  await t.pat.ok("POST", `${t.T}/costs`, { title: "Firewood", cents: 6000, currency: "CAD", paidBy: pat, split: all });
  const v = await t.view(t.robin), costOf = (title: string) => v.costs.find((c) => c.title === title)!.id;
  const off = (b: Browser, body: object = {}, id = pat) => b.call("POST", `${t.T}/people/${id}/off`, body);
  const back = (b: Browser) => b.call("POST", `${t.T}/people/${pat}/back`, {});
  return { ...t, stayId, car, cooler, v, deposit: costOf("Deposit"), firewood: costOf("Firewood"), off, back };
}
const who = (v: TripView) => v.people.map((p) => p.name);

describe("taking someone off", () => {
  it("keeps what they owe, without the costs they don't pay for, and frees the rest", async () => {
    const t = await full();
    expect(whatElse(t.v, t.v.people[1], "2027-03-01").map((c) => [c.title, ...c.lines])).toEqual([
      ["The loft is free", "Pat's room in Blue house"], ["Pat's car has no driver", "Lee was riding in it"], ["Nobody is bringing the big cooler", "Pat was"], ["Blue house is $1,050 each", "It was $700"],
    ]);
    // A cost that's gone, or that they have no part in, is nothing to refuse it for.
    const { status, json: v } = await t.off(t.robin, { out: [t.firewood, "gone"] });
    expect([status, who(v), v.off]).toEqual([200, ["Robin", "Lee"], [{ id: t.ids.pat, name: "Pat", color: 1, pay: {} }]]);
    expect(v.costs.map((c: Cost) => [c.title, c.cents, c.split.length])).toEqual([["Firewood", 6000, 2], ["Deposit", 60000, 3]]);
    expect(settleUp(v.costs, {}).find((o) => o.from === t.ids.pat)).toEqual({ from: t.ids.pat, to: t.ids.robin, cents: 14000, currency: "CAD" });
    expect(v.stays[0].rooms.map((r: { people: string[] }) => r.people)).toEqual([[], [t.ids.robin, t.ids.lee]]);
    expect([noDriver(v.cars[0]), v.cars[0].riders, nobodyBrings(v.packing[0])]).toEqual([true, [t.ids.lee], true]);
  });
  it("asks the others about a house's cost again, because each pays more", async () => {
    const t = await full();
    for (const part of ["around", "room", "stairs", "nearby", "cost"] as const) await t.answer(t.lee, t.stayId, part);
    await t.off(t.robin);
    expect((await t.stay(t.lee, t.stayId)).answers.filter((a) => a.stale).map((a) => a.part)).toEqual(["cost"]);
  });
  it("is a planner's to do, and not to themselves", async () => {
    const t = await full();
    expect([(await t.off(t.lee)).status, (await t.off(t.pat)).status, (await t.off(t.robin, {}, t.ids.robin)).status, (await t.off(t.robin, {}, "nobody")).status, (await t.off(t.robin, { out: "all" })).status]).toEqual([403, 403, 400, 404, 400]);
    await t.off(t.robin);
    expect([(await t.back(t.lee)).status, (await t.off(t.robin)).status]).toEqual([403, 404]);
  });
  it("just deletes someone who isn't part of anything", async () => {
    const t = await trip();
    const sam = (await t.robin.ok("POST", `${t.T}/people`, { name: "Sam" })).people.at(-1);
    expect([sam.kept, (await t.view(t.robin)).people.map((p) => p.kept), "kept" in (await t.view(t.pat)).people[3]]).toEqual([false, [true, true, true, false], false]);
    const v = await t.robin.ok("POST", `${t.T}/people/${sam.id}/off`, {});
    expect([who(v), v.off]).toEqual([["Robin", "Pat", "Lee"], []]);
    // Down for one thing is enough to be kept.
    const kim = (await t.robin.ok("POST", `${t.T}/people`, { name: "Kim" })).people.at(-1);
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Gas", cents: 100, currency: "CAD", paidBy: t.ids.pat, split: [kim.id] });
    expect((await t.robin.ok("POST", `${t.T}/people/${kim.id}/off`, {})).off.map((p: { name: string }) => p.name)).toEqual(["Kim"]);
  });
  it("puts them back with what they said, what they drove and what they were bringing", async () => {
    const t = await full();
    await t.answer(t.pat, t.stayId, "around", "no", "Too far from town");
    await t.off(t.robin, { out: [t.firewood] });
    expect((await t.stay(t.robin, t.stayId)).answers).toEqual([]);
    const { json: v } = await t.back(t.robin);
    expect([who(v), v.off, v.cars[0].driver, v.packing[0].broughtBy]).toEqual([["Robin", "Pat", "Lee"], [], t.ids.pat, t.ids.pat]);
    expect(v.stays[0].answers).toMatchObject([{ personId: t.ids.pat, answer: "no", note: "Too far from town" }]);
    expect(v.costs.find((c: Cost) => c.title === "Firewood").split).toHaveLength(2);
    expect((await t.view(t.pat)).title).toBe("The coast");
    expect((await t.back(t.robin)).status).toBe(200);
  });
  it("leaves the car and the cooler with whoever took over", async () => {
    const t = await full();
    await t.off(t.robin);
    await t.robin.ok("PATCH", `${t.T}/cars/${t.car}`, { driver: t.ids.robin });
    await t.lee.ok("PATCH", `${t.T}/packing/${t.cooler}`, { bring: true });
    // Taking over and then not after all doesn't make it theirs again.
    await t.lee.ok("PATCH", `${t.T}/packing/${t.cooler}`, { bring: false });
    const { json: v } = await t.back(t.robin);
    expect([v.cars[0].driver, v.packing[0].broughtBy, nobodyBrings(v.packing[0])]).toEqual([t.ids.robin, null, false]);
  });
  it("doesn't put them back in a car that filled up", async () => {
    const t = await full();
    await t.off(t.robin);
    await t.robin.ok("PATCH", `${t.T}/cars/${t.car}`, { seats: 1 });
    expect((await t.back(t.robin)).json.cars[0]).toMatchObject({ driver: null, riders: [t.ids.lee] });
  });
  it("takes their planning, answers about dates, votes and days off everyone's", async () => {
    const t = await trip();
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: true });
    await t.robin.ok("POST", `${t.T}/questions`, { title: "Dinner?", options: ["Fish", "Pasta"] });
    const q = (await t.view(t.pat)).questions[0].id;
    for (const b of [t.pat, t.robin]) await b.ok("PUT", `${t.T}/questions/${q}/vote`, { option: 0 });
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: "fly", at: "12:40" });
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/off`, {});
    const v = await t.view(t.robin);
    expect([v.questions[0].answered, v.questions[0].votes, v.travel]).toEqual([1, [{ personId: t.ids.robin, option: 0, by: null }], []]);
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/back`, {});
    const again = await t.view(t.robin);
    expect([again.people[1].planner, again.questions[0].answered, again.travel.length]).toEqual([false, 2, 1]);
  });
  it("keeps a flight only they were on as theirs, and a planned cost only for them off the list", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: "Pat's flight", day: "2027-07-10", at: "09:00", in: [t.ids.pat] });
    await t.robin.ok("POST", `${t.T}/items`, { kind: "do", title: "Boat ride", day: "2027-07-11", in: [t.ids.pat, t.ids.lee] });
    const [flight, boat] = (await t.view(t.robin)).items;
    if (!flight.in.length) await t.pat.ok("PUT", `${t.T}/items/${flight.id}/coming`, { coming: true });
    for (const b of [t.pat, t.lee]) await b.ok("PUT", `${t.T}/items/${boat.id}/coming`, { coming: true });
    await t.robin.ok("POST", `${t.T}/planned`, { title: "Pat's bike", cents: 5000, currency: "CAD", each: false, split: [t.ids.pat] });
    await t.robin.ok("POST", `${t.T}/planned`, { title: "Canoe", cents: 5000, currency: "CAD", each: false, split: [t.ids.pat, t.ids.lee] });
    expect(whatElse(await t.view(t.robin), (await t.view(t.robin)).people[1], "2027-03-01").map((c) => c.title)).toEqual(["Nobody else is on Pat's flight", "Pat's bike isn't a planned cost anymore"]);
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/off`, {});
    const v = await t.view(t.lee);
    expect([v.items.map((i) => i.in), v.planned.map((p) => [p.title, p.split])]).toEqual([[[t.ids.pat], [t.ids.lee]], [["Canoe", [t.ids.lee]]]]);
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/back`, {});
    expect((await t.view(t.lee)).planned.map((p) => p.split.length)).toEqual([1, 2]);
  });
  it("doesn't take a second person with the name of someone who can be put back", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/off`, {});
    expect((await t.robin.call("POST", `${t.T}/people`, { name: "pat" })).json.error).toContain('press "Put Pat back"');
    expect((await t.robin.call("PATCH", `${t.T}/people/${t.ids.lee}`, { name: "Pat" })).status).toBe(409);
  });
  it("keeps them in a house with nobody else named, so it doesn't turn into everyone's", async () => {
    const t = await trip();
    const id = await t.house({ who: [t.ids.pat] });
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/off`, {});
    expect((await t.stay(t.robin, id)).who).toEqual([t.ids.pat]);
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { title: "Cabin" });
    expect((await t.stay(t.robin, id)).who).toEqual([t.ids.pat]);
  });
});

describe("saying it yourself", () => {
  it("tells the planners and nobody else, and changes nothing until one of them acts", async () => {
    const t = await full();
    const say = (b: Browser, body: object) => b.call("PUT", `${t.T}/leaving`, body);
    expect((await say(t.pat, { leaving: "I'll still pay for the deposit" })).json.people[1].leaving).toBe("I'll still pay for the deposit");
    expect((await t.view(t.robin)).people.map((p) => p.leaving)).toEqual([null, "I'll still pay for the deposit", null]);
    expect(JSON.stringify(await t.view(t.lee))).not.toContain("still pay");
    expect((await t.view(t.lee)).cars[0].driver).toBe(t.ids.pat);
    await say(t.pat, { leaving: null });
    expect((await t.view(t.robin)).people[1].leaving).toBeNull();
    await say(t.pat, { leaving: "" });
    expect((await t.view(t.robin)).people[1].leaving).toBe("");
    // A planner can take it back for them, and nobody can say it for somebody else.
    expect([(await say(t.lee, { person: t.ids.pat, leaving: null })).status, (await say(t.robin, { person: t.ids.pat, leaving: "" })).status, (await say(t.robin, { person: t.ids.pat, leaving: null })).json.people[1].leaving]).toEqual([403, 403, null]);
    expect((await say(t.pat, { leaving: "x".repeat(301) })).status).toBe(400);
  });
  it("is cleared by being taken off, and isn't for the only planner", async () => {
    const t = await trip();
    expect((await t.robin.call("PUT", `${t.T}/leaving`, { leaving: "" })).status).toBe(409);
    await t.pat.ok("PUT", `${t.T}/leaving`, { leaving: "Sorry" });
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/off`, {});
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/back`, {});
    expect((await t.view(t.robin)).people[1].leaving).toBeNull();
  });
});

describe("what somebody has to do after they've gone home", () => {
  const at = async () => {
    const t = await trip();
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { leaves: "2027-07-13" });
    for (const [title, day] of [["Get ice", "2027-07-14"], ["Pack the car", "2027-07-13"], ["Send the pictures", "2027-07-25"]]) await t.robin.ok("POST", `${t.T}/jobs`, { title, day, who: t.ids.pat });
    await t.robin.ok("POST", `${t.T}/cars`, { title: "The van", seats: 5, driver: t.ids.pat });
    await t.lee.ok("PUT", `${t.T}/cars/${(await t.view(t.lee)).cars[0].id}/riding`, { riding: true });
    return t;
  };
  it("is a job on a later day of the trip, and a car others are still in", async () => {
    const t = await at(), v = await t.view(t.robin);
    expect(afterTheyGo(v, "2027-07-01")).toMatchObject([
      { title: "Pat has a job after they leave", facts: ["Get ice", "Wednesday, July 14"], text: "Pat has a job after they leave: Get ice, on Wednesday, July 14. They leave Tuesday, July 13." },
      { title: "The van has no driver after July 13", facts: ["Pat is driving, and leaves that day", "Still riding in it:"], who: [t.ids.lee] },
    ]);
  });
  it("is nothing once it's done, its day has passed, they stay, or everyone in the car has left too", async () => {
    const t = await at(), v = await t.view(t.robin), job = v.jobs!.find((j) => j.title === "Get ice")!;
    const jobs = (x: TripView, today = "2027-07-01") => afterTheyGo(x, today).filter((c) => c.href !== "travel");
    expect([jobs({ ...v, jobs: [{ ...job, done: true }] }), jobs(v, "2027-07-15"), jobs({ ...v, people: v.people.map((p) => ({ ...p, leaves: null })) })]).toEqual([[], [], []]);
    expect(afterTheyGo({ ...v, jobs: [], people: v.people.map((p) => ({ ...p, leaves: "2027-07-13" })) }, "2027-07-01")).toEqual([]);
    expect(afterTheyGo({ ...v, jobs: [], cars: v.cars.map((c) => ({ ...c, riders: [] })) }, "2027-07-01")).toEqual([]);
  });
});
