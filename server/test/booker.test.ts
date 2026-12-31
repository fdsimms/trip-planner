import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { workLeft } from "../../shared/remind.ts";
import { tripTasks } from "../../shared/tasks.ts";

async function ferry() {
  const t = await trip();
  const { items } = await t.robin.ok("POST", `${t.T}/items`, { kind: "do", title: "Ferry", book: true, bookBy: "2027-05-01" });
  const id: string = items[0].id;
  const item = async (who = t.robin) => (await t.view(who)).items.find((i) => i.id === id)!;
  const put = (who: typeof t.robin, person: string | null, more: object = {}) => who.call("PUT", `${t.T}/items/${id}/booker`, { person, ...more });
  const booked = (who: typeof t.robin, body: object = {}) => who.call("PUT", `${t.T}/items/${id}/booked`, body);
  return { ...t, id, item, put, booked };
}

describe("who's booking something", () => {
  it("lets a planner put anyone but a child down, and take the name off", async () => {
    const t = await ferry();
    for (const id of [t.ids.robin, t.ids.pat, null]) {
      expect((await t.put(t.robin, id)).status).toBe(200);
      expect((await t.item()).booker).toBe(id);
    }
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { app: "child" });
    expect((await t.put(t.robin, t.ids.lee)).status).toBe(400);
    expect((await t.put(t.pat, t.ids.pat)).status).toBe(403);
  });
  it("lets whoever is down for it say it's booked, with the number, and nobody else who isn't planning", async () => {
    const t = await ferry();
    await t.put(t.robin, t.ids.pat);
    expect((await t.booked(t.lee)).status).toBe(403);
    expect((await t.booked(t.pat, { confirmation: " HM-20418 " })).status).toBe(200);
    expect(await t.item()).toMatchObject({ book: false, bookBy: null, booker: null, confirmation: "HM-20418" });
    expect((await t.booked(t.pat)).status).toBe(409);
    // What a planner typed before stays when there's no number to add.
    await t.robin.ok("PATCH", `${t.T}/items/${t.id}`, { book: true });
    expect((await t.booked(t.robin)).status).toBe(200);
    expect((await t.item()).confirmation).toBe("HM-20418");
  });
  it("lets them say they can't, and why, to the planners alone, until somebody else is going to", async () => {
    const t = await ferry();
    await t.put(t.robin, t.ids.pat);
    expect((await t.put(t.lee, null)).status).toBe(403);
    expect((await t.put(t.pat, t.ids.lee)).status).toBe(403);
    expect((await t.put(t.pat, null, { cant: "My card doesn't work there" })).status).toBe(200);
    expect(await t.item()).toMatchObject({ booker: null, cant: { personId: t.ids.pat, note: "My card doesn't work there" } });
    for (const b of [t.pat, t.lee]) expect(JSON.stringify(await t.view(b))).not.toContain("My card");
    await t.put(t.robin, t.ids.lee);
    expect((await t.item()).cant).toBe(null);
    // A planner taking the name off again isn't somebody saying they can't.
    await t.put(t.robin, null);
    expect((await t.item()).cant).toBe(null);
  });
  it("says whether they've seen it, to them and the planners", async () => {
    const t = await ferry();
    await t.put(t.robin, t.ids.pat);
    expect([(await t.item()).bookerSeen, (await t.item(t.pat)).bookerSeen, (await t.item(t.lee)).bookerSeen]).toEqual([false, false, undefined]);
    await t.lee.ok("PUT", `${t.T}/jobs/seen`, { ids: [t.id] });
    expect((await t.item()).bookerSeen).toBe(false);
    await t.pat.ok("PUT", `${t.T}/jobs/seen`, { ids: [t.id] });
    expect((await t.item()).bookerSeen).toBe(true);
  });
  it("stays theirs when they stop planning, and opens up again once it's booked", async () => {
    const t = await ferry();
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: true });
    await t.put(t.robin, t.ids.pat);
    await t.robin.ok("PATCH", `${t.T}/items/${t.id}`, { title: "The ferry" });
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: false });
    expect((await t.item()).booker).toBe(t.ids.pat);
    await t.robin.ok("PATCH", `${t.T}/items/${t.id}`, { book: false, bookBy: null });
    expect((await t.item()).booker).toBe(null);
    expect((await t.put(t.robin, t.ids.robin)).status).toBe(409);
  });
  it("is one of their jobs until it's booked", async () => {
    const t = await ferry(), left = async (b: typeof t.robin) => { const v = await t.view(b); return [workLeft(v, v.me, "2027-03-01").books.map((i) => i.title), tripTasks(v, "2027-03-01").map((x) => x.key).filter((k) => k.startsWith("book:"))]; };
    // Nobody is down for it, so it's any planner's.
    expect([await left(t.robin), await left(t.pat)]).toEqual([[[], [`book:${t.id}`]], [[], []]]);
    await t.put(t.robin, t.ids.pat);
    expect([await left(t.robin), await left(t.pat)]).toEqual([[[], []], [["Ferry"], [`book:${t.id}`]]]);
    await t.booked(t.pat);
    expect(await left(t.pat)).toEqual([[], []]);
  });
});
