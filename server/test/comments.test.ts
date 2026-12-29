import { describe, expect, it } from "vitest";
import { PARTS } from "../../shared/types.ts";
import { trip } from "./helpers.ts";

type T = Awaited<ReturnType<typeof trip>>;
const all = async (t: T, b: T["pat"], stay: string) => { for (const p of PARTS) await t.answer(b, stay, p); };

describe("comments on a place", () => {
  it("are only counted for someone until they've answered all five parts", async () => {
    const t = await trip();
    const h = await t.house();
    await all(t, t.pat, h);
    await t.pat.ok("POST", `${t.T}/comments`, { stayId: h, text: "The second bedroom looks tiny" });
    expect(JSON.stringify(await t.view(t.lee))).not.toContain("tiny");
    expect((await t.stay(t.lee, h)).talk).toEqual({ count: 1, comments: null, unread: [] });
    expect((await t.lee.call("POST", `${t.T}/comments`, { stayId: h, text: "Hi" })).status).toBe(403);
    await all(t, t.lee, h);
    expect((await t.stay(t.lee, h)).talk).toMatchObject({ count: 1, comments: [{ personId: t.ids.pat, text: "The second bedroom looks tiny" }], unread: [t.ids.pat] });
  });
  it("hides them again when a part changes, until it's answered again", async () => {
    const t = await trip();
    const h = await t.house();
    await all(t, t.pat, h);
    await t.pat.ok("POST", `${t.T}/comments`, { stayId: h, text: "Nice porch" });
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { doorSteps: 12 });
    expect((await t.stay(t.pat, h)).talk.comments).toBeNull();
  });
  it("are for whoever isn't staying there too", async () => {
    const t = await trip();
    const h = await t.house({ who: [t.ids.pat] });
    await t.lee.ok("POST", `${t.T}/comments`, { stayId: h, text: "Looks lovely" });
    expect((await t.stay(t.lee, h)).talk.comments).toHaveLength(1);
  });
  it("wait until the place is shown to everyone", async () => {
    const t = await trip();
    const h = await t.house({ shown: false });
    expect((await t.robin.call("POST", `${t.T}/comments`, { stayId: h, text: "Hm" })).status).toBe(409);
    expect((await t.pat.call("POST", `${t.T}/comments`, { stayId: h, text: "Hm" })).status).toBe(404);
  });
});

describe("comments on the plan and in Ideas", () => {
  const idea = async (t: T) => { const v = await t.pat.ok("POST", `${t.T}/items`, { title: "Rent canoes" }); return v.items[0].id as string; };
  const talk = async (t: T, b: T["pat"]) => (await t.view(b)).items[0].talk;
  it("are new to everyone else until they've seen them", async () => {
    const t = await trip();
    const itemId = await idea(t);
    await t.pat.ok("POST", `${t.T}/comments`, { itemId, text: "They close at 4" });
    expect((await talk(t, t.pat)).unread).toEqual([]);
    const [c] = (await talk(t, t.lee)).comments!;
    await t.lee.ok("PUT", `${t.T}/comments/seen`, { itemId, upTo: c.id });
    expect((await talk(t, t.lee)).unread).toEqual([]);
    await t.pat.ok("DELETE", `${t.T}/comments/${c.id}`);
    await t.pat.ok("POST", `${t.T}/comments`, { itemId, text: "No, 5" });
    expect((await talk(t, t.lee)).unread).toEqual([t.ids.pat]);
  });
  it("are deleted by their writer or a planner", async () => {
    const t = await trip();
    const itemId = await idea(t);
    await t.pat.ok("POST", `${t.T}/comments`, { itemId, text: "One" });
    await t.pat.ok("POST", `${t.T}/comments`, { itemId, text: "Two" });
    const [one, two] = (await talk(t, t.lee)).comments!;
    expect((await t.lee.call("DELETE", `${t.T}/comments/${one.id}`)).status).toBe(403);
    await t.pat.ok("DELETE", `${t.T}/comments/${one.id}`);
    await t.robin.ok("DELETE", `${t.T}/comments/${two.id}`);
    expect(await talk(t, t.lee)).toMatchObject({ count: 0, comments: [] });
  });
  it("go when what they're on does, and can't be empty", async () => {
    const t = await trip();
    const itemId = await idea(t);
    expect((await t.pat.call("POST", `${t.T}/comments`, { itemId, text: "  " })).status).toBe(400);
    await t.pat.ok("POST", `${t.T}/comments`, { itemId, text: "One" });
    await t.pat.ok("DELETE", `${t.T}/items/${itemId}`);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM comments").get()).toEqual({ n: 0 });
  });
});
