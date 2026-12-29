import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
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
