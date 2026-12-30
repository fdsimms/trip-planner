import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { yourDay } from "../../shared/rules.ts";
import { legs } from "../../shared/travel.ts";

describe("getting there and home", () => {
  it("is each person's own, or a planner's to say, and everyone sees it", async () => {
    const t = await trip();
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: "fly", at: "12:40", day: "2027-07-11" });
    expect((await t.pat.call("PUT", `${t.T}/travel/${t.ids.lee}`, { way: "there", how: "bus" })).status).toBe(403);
    await t.robin.ok("PUT", `${t.T}/travel/${t.ids.lee}`, { way: "there", how: "drive", at: "18:00" });
    const v = await t.view(t.lee);
    expect(v.people.find((p) => p.id === t.ids.pat)!.arrives).toBe("2027-07-11");
    const { said, quiet } = legs(v, "there");
    expect(said.map((l) => [l.day, l.how, l.people.map((p) => p.name)])).toEqual([["2027-07-10", "drive", ["Lee"]], ["2027-07-11", "fly", ["Pat"]]]);
    expect(quiet.map((p) => p.name)).toEqual(["Robin"]);
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: null });
    expect((await t.view(t.pat)).travel.map((x) => x.personId)).toEqual([t.ids.lee]);
  });
  it("saves nothing when the day isn't part of the trip", async () => {
    const t = await trip();
    expect((await t.pat.call("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "home", how: "fly", day: "2027-08-01" })).status).toBe(400);
    expect((await t.view(t.pat)).travel).toEqual([]);
  });
});

describe("a flight on the plan", () => {
  const fly = async (t: Awaited<ReturnType<typeof trip>>, day: string, at: string, until: string) => {
    await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: `Flight ${at}`, day, at, until });
    return (await t.view(t.robin)).items.find((i) => i.title === `Flight ${at}`)!.id;
  };
  const times = async (t: Awaited<ReturnType<typeof trip>>, way: "there" | "home") => legs(await t.view(t.robin), way).said.map((l) => [l.at, l.people.map((p) => p.name)]);
  it("says when everyone gets there and leaves, until they say otherwise", async () => {
    const t = await trip();
    await fly(t, "2027-07-10", "09:15", "12:40");
    await fly(t, "2027-07-17", "16:20", "19:45");
    expect(await times(t, "there")).toEqual([["12:40", ["Robin", "Pat", "Lee"]]]);
    expect(await times(t, "home")).toEqual([["16:20", ["Robin", "Pat", "Lee"]]]);
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: "drive", at: "18:00" });
    expect(await times(t, "there")).toEqual([["12:40", ["Robin", "Lee"]], ["18:00", ["Pat"]]]);
  });
  it("is only theirs once someone is in for it, and a choice isn't guessed", async () => {
    const t = await trip();
    const early = await fly(t, "2027-07-10", "09:00", "12:00");
    await fly(t, "2027-07-10", "10:00", "13:00");
    expect(await times(t, "there")).toEqual([]);
    await t.pat.ok("PUT", `${t.T}/items/${early}/coming`, { coming: true });
    expect(await times(t, "there")).toEqual([["12:00", ["Pat"]], ["13:00", ["Robin", "Lee"]]]);
  });
  it("goes by the day an overnight flight lands", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: "Red-eye", day: "2027-07-10", at: "22:00", until: "06:30", daysLater: 1 });
    // Nobody has said which day they get there, so one that leaves on the first day gets them there on the second.
    const days = async (way: "there" | "home") => legs(await t.view(t.robin), way).said.map((l) => [l.day, l.at, l.people.map((p) => p.name)]);
    expect(await days("there")).toEqual([["2027-07-11", "06:30", ["Robin", "Pat", "Lee"]]]);
    await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { arrives: "2027-07-11" });
    expect(await days("there")).toEqual([["2027-07-11", "06:30", ["Robin", "Pat", "Lee"]]]);
    // It's still Pat's, though it leaves before their first day.
    const v = await t.view(t.pat), pat = v.people.find((p) => p.id === t.ids.pat)!;
    expect(yourDay(v.items, pat, v.people).mine.map((i) => i.title)).toEqual(["Red-eye"]);
    expect(await (await t.pat.raw("GET", `${t.T}/calendar.ics`)).text()).toContain("SUMMARY:Red-eye");
    await t.pat.ok("PUT", `${t.T}/items/${v.items[0].id}/coming`, { coming: false });
    expect(await days("there")).toEqual([["2027-07-11", "06:30", ["Robin", "Lee"]]]);
  });
  it("finds the overnight one home, which leaves the day before the last", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: "Night flight", day: "2027-07-16", at: "21:00", until: "07:00", daysLater: 1 });
    expect(legs(await t.view(t.robin), "home").said.map((l) => [l.day, l.at, l.people.length])).toEqual([["2027-07-16", "21:00", 3]]);
  });
  it("tells a connection from a night train that's part of the trip", async () => {
    const t = await trip();
    await fly(t, "2027-07-10", "09:00", "12:00");
    await t.robin.ok("POST", `${t.T}/items`, { kind: "train", title: "Night train", day: "2027-07-10", at: "20:00", until: "07:00", daysLater: 1 });
    expect(await times(t, "there")).toEqual([["12:00", ["Robin", "Pat", "Lee"]]]);
  });
  it("takes the overnight one after a short hop, and the one after that", async () => {
    const t = await trip();
    await fly(t, "2027-07-10", "09:00", "12:00");
    await t.robin.ok("POST", `${t.T}/items`, { kind: "flight", title: "Red-eye", day: "2027-07-10", at: "15:00", until: "06:30", daysLater: 1 });
    expect(await times(t, "there")).toEqual([["06:30", ["Robin", "Pat", "Lee"]]]);
    // And the next morning's flight from where that one lands.
    await fly(t, "2027-07-11", "08:00", "10:15");
    expect(await times(t, "there")).toEqual([["10:15", ["Robin", "Pat", "Lee"]]]);
  });
  it("fills in from a train, bus or boat too", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { kind: "boat", title: "The ferry", day: "2027-07-10", at: "13:00", until: "14:30" });
    expect((await times(t, "there"))[0][0]).toBe("14:30");
    expect(legs(await t.view(t.robin), "there").said[0].how).toBe("ferry");
  });
  it("takes the end of a connection on the way there", async () => {
    const t = await trip();
    await fly(t, "2027-07-10", "06:00", "08:00");
    await fly(t, "2027-07-10", "09:00", "12:00");
    expect((await times(t, "there"))[0][0]).toBe("12:00");
  });
});

describe("the calendar file", () => {
  it("has your own way there and the car you're in", async () => {
    const t = await trip();
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: "train", at: "14:05" });
    await t.robin.ok("POST", `${t.T}/cars`, { title: "The van", driver: t.ids.pat, seats: 4 });
    const ics = async (who: typeof t.pat) => (await who.raw("GET", `${t.T}/calendar.ics`)).text();
    expect(await ics(t.pat)).toContain("SUMMARY:Getting there: by train");
    expect(await ics(t.pat)).toContain("DTSTART:20270710T140500");
    expect(await ics(t.pat)).toContain("SUMMARY:Your car: The van");
    expect(await ics(t.robin)).not.toContain("The van");
  });
});

describe("cars", () => {
  const add = async (t: Awaited<ReturnType<typeof trip>>, facts: object = {}) => (await t.pat.ok("POST", `${t.T}/cars`, { title: "The van", driver: t.ids.pat, seats: 2, ...facts })).cars[0].id as string;
  it("fills up, and the driver has one of the seats", async () => {
    const t = await trip();
    const c = await add(t);
    await t.lee.ok("PUT", `${t.T}/cars/${c}/riding`, { riding: true });
    await t.lee.ok("PUT", `${t.T}/cars/${c}/riding`, { riding: true });
    expect((await t.robin.call("PUT", `${t.T}/cars/${c}/riding`, { riding: true })).json.error).toBe("That car is full.");
    expect((await t.pat.call("PATCH", `${t.T}/cars/${c}`, { seats: 1 })).status).toBe(409);
    // A rider who takes the wheel isn't counted twice.
    await t.robin.ok("PATCH", `${t.T}/cars/${c}`, { driver: t.ids.lee });
    expect((await t.view(t.pat)).cars[0]).toMatchObject({ driver: t.ids.lee, riders: [] });
  });
  it("keeps other people's seats and cars to planners", async () => {
    const t = await trip();
    expect((await t.pat.call("POST", `${t.T}/cars`, { title: "Lee's", driver: t.ids.lee, seats: 4 })).status).toBe(403);
    const c = await add(t, { seats: 4 });
    expect((await t.lee.call("PATCH", `${t.T}/cars/${c}`, { title: "Mine" })).status).toBe(403);
    expect((await t.lee.call("DELETE", `${t.T}/cars/${c}`)).status).toBe(403);
    expect((await t.lee.call("PUT", `${t.T}/cars/${c}/riding`, { person: t.ids.robin, riding: true })).status).toBe(403);
    await t.robin.ok("PUT", `${t.T}/cars/${c}/riding`, { person: t.ids.lee, riding: true });
    await t.pat.ok("DELETE", `${t.T}/cars/${c}`);
  });
  it("goes on without someone who's taken off the trip", async () => {
    const t = await trip();
    const c = await add(t, { seats: 4 });
    await t.lee.ok("PUT", `${t.T}/cars/${c}/riding`, { riding: true });
    await t.lee.ok("PUT", `${t.T}/travel/${t.ids.lee}`, { way: "home", how: "ride" });
    for (const id of [t.ids.pat, t.ids.lee]) await t.robin.ok("DELETE", `${t.T}/people/${id}`);
    const v = await t.view(t.robin);
    expect(v.cars[0]).toMatchObject({ driver: null, riders: [] });
    expect(v.travel).toEqual([]);
  });
  it("is nobody's business off the trip", async () => {
    const t = await trip();
    const c = await add(t);
    for (const [m, p] of [["POST", "/cars"], ["DELETE", `/cars/${c}`], ["PUT", `/travel/${t.ids.pat}`]]) expect((await t.browser().call(m, t.T + p, {})).status).toBe(401);
  });
});
