import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "../../shared/types.ts";
import { ACTIVITY_NAMES, activityOf, iconOf, WORDS } from "../../shared/activities.ts";
import { trip } from "./helpers.ts";

const of = (title: string) => activityOf({ title });

describe("an activity's icon", () => {
  it("follows the name, and the last word that says something wins", () => {
    expect(of("Lighthouse walk")).toBe("hike");
    expect(of("Whale boat")).toBe("sail");
    expect(of("Puffin boat tour")).toBe("sail");
    expect(of("HOCKEY GAME!")).toBe("game");
    expect(of("Grandma's 80th birthday")).toBe("party");
  });
  it("goes by what it is before where it is", () => {
    expect(of("Hike to the falls")).toBe("hike");
    expect(of("Birthday party at the beach")).toBe("party");
    expect(of("Museum of surfing")).toBe("sights");
    expect(of("Picnic at the beach")).toBe("rest");
    expect(of("At the hockey game")).toBe("game");
    // Not the "to" or the "in" inside a word.
    expect(of("Mountain tour")).toBe("hike");
  });
  it("finds a word with an s on the end, and never part of a word", () => {
    expect(of("Museums")).toBe("sights");
    expect(of("Hot springs")).toBe("rest");
    expect(of("Skiing")).toBe("snow");
    expect(of("Matchmaking")).toBe("star");
    expect(of("Boathouse")).toBe("star");
  });
  it("is a star when the name says nothing", () => {
    expect(of("Quilting")).toBe("star");
    expect(of("")).toBe("star");
    expect(of("2:30")).toBe("star");
  });
  it("is the one somebody picked, whatever it's called", () => {
    expect(activityOf({ title: "Lighthouse walk", activity: "animals" })).toBe("animals");
    expect(activityOf({ title: "Lighthouse walk", activity: null })).toBe("hike");
  });
  it("is only for activities", () => {
    expect(iconOf({ kind: "do", title: "Boat trip" })).toBe("sail");
    expect(iconOf({ kind: "eat", title: "Lunch at the museum" })).toBe("eat");
    expect(iconOf({ kind: "boat", title: "Ferry to the island" })).toBe("boat");
  });
  it("has each word once, in lower case, and a name for every icon", () => {
    const words = Object.values(WORDS).flatMap((w) => w.split(" "));
    expect(words.filter((w, n) => words.indexOf(w) !== n)).toEqual([]);
    expect(words.filter((w) => !/^\p{Ll}+$/u.test(w))).toEqual([]);
    expect(Object.keys(ACTIVITY_NAMES)).toEqual([...ACTIVITIES]);
  });
});

describe("picking one", () => {
  const add = async (body: object = {}) => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { title: "Lighthouse walk", day: "2027-07-11", ...body });
    const one = async () => (await t.view(t.pat)).items[0];
    return { ...t, one, path: `${t.T}/items/${(await one()).id}` };
  };
  it("is kept when something else changes, and can go back to following the name", async () => {
    const t = await add();
    expect((await t.one()).activity).toBe(null);
    await t.robin.ok("PATCH", t.path, { activity: "sights" });
    await t.robin.ok("PATCH", t.path, { title: "Lighthouse" });
    expect((await t.one()).activity).toBe("sights");
    await t.robin.ok("PATCH", t.path, { activity: null });
    expect((await t.one()).activity).toBe(null);
  });
  it("goes when it turns into something with an icon of its own", async () => {
    const t = await add({ activity: "sights" });
    await t.robin.ok("PATCH", t.path, { kind: "eat" });
    expect((await t.one()).activity).toBe(null);
  });
  it("is refused when there's no such icon, or it isn't an activity", async () => {
    const t = await add();
    expect((await t.robin.call("PATCH", t.path, { activity: "volcano" })).status).toBe(400);
    expect((await t.robin.call("PATCH", t.path, { kind: "eat", activity: "party" })).status).toBe(400);
    expect((await t.one()).activity).toBe(null);
  });
  it("can be done by whoever added an idea", async () => {
    const t = await trip();
    await t.pat.ok("POST", `${t.T}/items`, { title: "The blue door", activity: "shop" });
    expect((await t.view(t.robin)).items[0].activity).toBe("shop");
  });
});
