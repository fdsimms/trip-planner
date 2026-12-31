import { expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { lastChance } from "../../shared/souvenirs.ts";
import { canHold, withHeld } from "../../shared/held.ts";

const ID = "abcDEF123_-9";

it("lets only whoever is getting one of the group's check it off", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/souvenirs`, { id: ID, what: "Magnet", shared: true });
  const path = `${t.T}/souvenirs/${ID}`;
  expect((await t.pat.call("PATCH", path, { got: true })).status).toBe(403);
  await t.pat.ok("PATCH", path, { get: true });
  expect((await t.lee.call("PATCH", path, { get: true })).json.error).toBe("Pat is already getting that.");
  await t.pat.ok("PATCH", path, { got: true });
  await t.pat.ok("PATCH", path, { get: true });
  expect((await t.view(t.lee)).souvenirs[0]).toMatchObject({ getBy: t.ids.pat, got: true });
  // A planner can take over, and it isn't had anymore.
  await t.robin.ok("PATCH", path, { get: true });
  expect((await t.view(t.lee)).souvenirs[0]).toMatchObject({ getBy: t.ids.robin, got: false });
});

it("keeps a price as a note, and refuses what doesn't add up", async () => {
  const t = await trip();
  const add = (b: object) => t.pat.call("POST", `${t.T}/souvenirs`, b);
  expect((await add({ who: "", what: " " })).status).toBe(400);
  expect((await add({ who: "Mom", shared: true })).status).toBe(400);
  expect((await add({ who: "Mom", cents: 500 })).status).toBe(400);
  expect((await add({ who: "Mom", cents: 550, currency: "JPY" })).status).toBe(400);
  expect((await add({ who: "Mom", stopId: "nope" })).status).toBe(409);
  expect((await add({ who: "Mom", cents: 500, currency: "CAD" })).status).toBe(200);
  const v = await t.view(t.pat);
  expect([v.costs, v.souvenirs.length]).toEqual([[], 1]);
});

it("frees what someone was getting when they're taken off, and gives it back if they come", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/souvenirs`, { id: ID, what: "Magnet", shared: true });
  await t.pat.ok("PATCH", `${t.T}/souvenirs/${ID}`, { get: true });
  await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/off`, {});
  expect((await t.view(t.robin)).souvenirs[0]).toMatchObject({ getBy: null, leftBy: t.ids.pat });
  expect((await t.view(t.pat)).souvenirs).toEqual([]);
  await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/back`, {});
  expect((await t.view(t.robin)).souvenirs[0]).toMatchObject({ getBy: t.ids.pat, leftBy: null });
});

it("shows what's waiting to be sent the way the server will save it", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/souvenirs`, { what: "Magnet", shared: true });
  const before = await t.view(t.pat);
  const magnet = `/souvenirs/${before.souvenirs[0].id}`;
  const held = [
    { method: "POST", path: "/souvenirs", body: { id: ID, who: " Mom ", what: "Tea", stopId: null, cents: null, currency: null, shared: false } },
    { method: "PATCH", path: `/souvenirs/${ID}`, body: { cents: 1200, currency: "CAD" } },
    { method: "PATCH", path: `/souvenirs/${ID}`, body: { got: true } },
    { method: "PATCH", path: magnet, body: { get: true } },
    { method: "PATCH", path: magnet, body: { got: true } },
  ];
  for (const h of held) expect(canHold(h.method, h.path)).toBe(true);
  const guess = withHeld(before, held);
  // Sent twice, as a bad signal might.
  for (const h of [...held, ...held]) await t.pat.ok(h.method, t.T + h.path, h.body);
  expect(guess).toEqual(await t.view(t.pat));
});

it("says what's still to find when it's the last chance", () => {
  const one = (id: string, more: object = {}) => ({ id, mine: true, who: "", what: id, stopId: null, cents: null, currency: null, got: false, getBy: null, ...more });
  const stops = [{ id: "k", name: "Kyoto", firstDay: "2027-07-10", lastDay: "2027-07-12" }, { id: "o", name: "Osaka", firstDay: "2027-07-13", lastDay: "2027-07-17" }];
  const t = { me: "p", startsOn: "2027-07-10", endsOn: "2027-07-17", stops, souvenirs: [one("tea", { stopId: "k" }), one("any"), one("had", { got: true }), one("theirs", { mine: false, getBy: "q" }), one("ours", { mine: false, getBy: "p", stopId: "o" })] };
  const said = (day: string) => { const found = lastChance(t, day); return found && [found.title, ...found.items.map((s) => s.id)]; };
  expect(said("2027-07-11")).toBeNull();
  expect(said("2027-07-12")).toEqual(["Last day in Kyoto", "tea"]);
  expect(said("2027-07-16")).toEqual(["Going home tomorrow", "any", "ours"]);
  expect(said("2027-07-17")).toEqual(["Last day of the trip", "any", "ours"]);
  expect(said("2027-07-18")).toBeNull();
});
