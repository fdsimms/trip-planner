import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";

const dates = { title: "The coast", startsOn: "2027-07-10", endsOn: "2027-07-17" };

describe("the drawing at the top of a trip", () => {
  it("is the harbor until a planner picks another, and the group link shows it", async () => {
    const t = await trip();
    expect((await t.view(t.pat)).scene).toBe("harbor");
    await t.robin.ok("PATCH", t.T, { ...dates, scene: "desert" });
    expect((await t.view(t.pat)).scene).toBe("desert");
    expect((await t.browser().ok("POST", "/group", { token: t.token })).scene).toBe("desert");
  });
  it("stays when a page that doesn't know about it changes the trip", async () => {
    const t = await trip();
    await t.robin.ok("PATCH", t.T, { ...dates, scene: "city" });
    await t.robin.ok("PATCH", t.T, { ...dates, title: "North" });
    expect((await t.view(t.robin)).scene).toBe("city");
  });
  it("can't be changed by someone who isn't planning, or to something that isn't a choice", async () => {
    const t = await trip();
    expect((await t.pat.call("PATCH", t.T, { ...dates, scene: "beach" })).status).toBe(403);
    expect((await t.robin.call("PATCH", t.T, { ...dates, scene: "moon" })).status).toBe(400);
    expect((await t.browser().call("POST", "/trips", { title: "New", name: "Sam", scene: "moon" })).status).not.toBe(200);
  });
});
