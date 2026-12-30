import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { differsText, stopOfStay, stopsToAsk, wantsAt } from "../../shared/wants.ts";
import type { Person, Stay, Stop, TripView, Wants } from "../../shared/types.ts";

const ALL: Wants = { around: "town", neighbors: "fine", stairs: "few", shower: "own", more: "A kettle" };

describe("what people want at each stop", () => {
  const stops: Stop[] = [{ id: "l", name: "Lisbon", firstDay: "2027-05-10", lastDay: "2027-05-13" }, { id: "p", name: "Porto", firstDay: "2027-05-13", lastDay: "2027-05-15" }];
  const at = { p: { stairs: "fine" } } as const;

  it("is what they said for everywhere, with what's different where the place is", () => {
    expect(wantsAt({ ...ALL, at }, { checkIn: "2027-05-14", town: "" }, stops)).toEqual({ ...ALL, stairs: "fine" });
    expect(wantsAt({ ...ALL, at }, { checkIn: "2027-05-11", town: "Porto" }, stops)).toEqual(ALL);
    expect(wantsAt({ ...ALL, at }, { checkIn: null, town: "porto, near the river" }, stops)).toEqual({ ...ALL, stairs: "fine" });
    expect(wantsAt({ ...ALL, at }, { checkIn: null, town: "" }, stops)).toEqual(ALL);
    expect(wantsAt(null, { checkIn: null, town: "" }, stops)).toBeNull();
  });
  it("doesn't guess which of two stops with one name a place is at", () => {
    expect(stopOfStay({ checkIn: null, town: "Lisbon" }, [...stops, { ...stops[0], id: "l2" }])).toBeUndefined();
  });
  it("asks about stops with nothing booked for them", () => {
    const person = { id: "a", wants: ALL, arrives: null, leaves: null } as Person;
    const booked = (checkIn: string, who: string[] = []) => ({ booked: true, checkIn, town: "", who }) as unknown as Stay;
    const ask = (stays: Stay[], p = person) => stopsToAsk({ stops, stays } as unknown as TripView, p).map((s) => s.id);
    expect(ask([])).toEqual(["l", "p"]);
    // With one left, there's nothing for it to be different from.
    expect(ask([booked("2027-05-10")])).toEqual([]);
    expect(ask([booked("2027-05-10")], { ...person, wants: { ...ALL, at } })).toEqual(["p"]);
    expect(ask([booked("2027-05-10", ["b"])])).toEqual(["l", "p"]);
  });
  it("says what's different", () => {
    expect(differsText({ stairs: "fine", shower: "own" }, false)).toEqual(["Stairs are fine", "My own shower"]);
    expect(differsText({ shower: "own" }, true)).toEqual(["Their own shower"]);
  });
});

it("keeps what's different at each stop, and only that", async () => {
  const t = await trip();
  const stop = async (name: string, firstDay: string, lastDay: string) => (await t.robin.ok("POST", `${t.T}/stops`, { name, firstDay, lastDay }) as TripView).stops!.find((s) => s.name === name)!.id;
  const [cove, hills] = [await stop("Gull Cove", "2027-07-10", "2027-07-12"), await stop("The hills", "2027-07-13", "2027-07-17")];
  const wants = async () => (await t.view(t.pat)).people[1].wants;
  const say = (w: object) => t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { wants: { ...ALL, ...w } });
  await say({ at: { [cove]: { stairs: "few" }, [hills]: { around: "nature", stairs: "few" }, gone: { stairs: "fine" } } });
  expect(await wants()).toEqual({ ...ALL, at: { [hills]: { around: "nature" } } });
  // A page from before sends nothing about stops, and that takes nothing away.
  await say({ more: "Two kettles" });
  expect(await wants()).toEqual({ ...ALL, more: "Two kettles", at: { [hills]: { around: "nature" } } });
  // It becomes the same as everywhere when everywhere changes to it.
  await say({ around: "nature" });
  expect(await wants()).toEqual({ ...ALL, around: "nature" });
  await say({ at: { [hills]: { shower: "fine" } } });
  expect((await t.pat.call("PATCH", `${t.T}/people/${t.ids.pat}`, { wants: { ...ALL, at: { [hills]: { shower: "no" } } } })).status).toBe(400);
  await t.robin.ok("DELETE", `${t.T}/stops/${hills}`);
  expect(await wants()).toMatchObject({ around: "town", shower: "own" });
  expect((await wants())!.at ?? {}).toEqual({});
});

it("lets a planner say it for someone, and drops what they said once that person answers", async () => {
  const t = await trip();
  const v: TripView = await t.robin.ok("POST", `${t.T}/stops`, { name: "Gull Cove", firstDay: "2027-07-10", lastDay: "2027-07-12" });
  const cove = v.stops![0].id, wants = async () => (await t.view(t.pat)).people[1];
  await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { wants: { ...ALL, at: { [cove]: { stairs: "fine" } } } });
  expect(await wants()).toMatchObject({ wantsBy: t.ids.robin, wants: { at: { [cove]: { stairs: "fine" } } } });
  await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { wants: ALL });
  expect((await wants()).wants).toEqual(ALL);
  expect((await wants()).wantsBy).toBeNull();
});
