import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";

async function ferry() {
  const t = await trip();
  const { items } = await t.robin.ok("POST", `${t.T}/items`, { kind: "do", title: "Ferry", book: true });
  const id: string = items[0].id;
  const item = async () => (await t.view(t.robin)).items.find((i) => i.id === id)!;
  const put = (who: typeof t.robin, person: string | null) => who.call("PUT", `${t.T}/items/${id}/booker`, { person });
  return { ...t, id, item, put };
}

describe("who's booking something", () => {
  it("lets a planner put a planner down, and take the name off", async () => {
    const t = await ferry();
    expect((await t.put(t.robin, t.ids.robin)).status).toBe(200);
    expect((await t.item()).booker).toBe(t.ids.robin);
    expect((await t.put(t.robin, null)).status).toBe(200);
    expect((await t.item()).booker).toBe(null);
  });
  it("is only for planners, both asking and being asked", async () => {
    const t = await ferry();
    expect((await t.put(t.pat, t.ids.pat)).status).toBe(403);
    expect((await t.put(t.robin, t.ids.pat)).status).toBe(400);
    expect((await t.item()).booker).toBe(null);
  });
  it("opens up again when it's booked, or they stop planning", async () => {
    const t = await ferry();
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: true });
    await t.put(t.robin, t.ids.pat);
    await t.robin.ok("PATCH", `${t.T}/items/${t.id}`, { title: "The ferry" });
    expect((await t.item()).booker).toBe(t.ids.pat);
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: false });
    expect((await t.item()).booker).toBe(null);
    await t.put(t.robin, t.ids.robin);
    await t.robin.ok("PATCH", `${t.T}/items/${t.id}`, { book: false, bookBy: null });
    expect((await t.item()).booker).toBe(null);
    expect((await t.put(t.robin, t.ids.robin)).status).toBe(409);
  });
});
