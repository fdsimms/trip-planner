import { describe, expect, it } from "vitest";
import { notPicked, yourDay } from "../../shared/rules.ts";
import { toBook } from "../../shared/remind.ts";
import { trip, guest } from "./helpers.ts";

describe("how firm something on the plan is", () => {
  const add = async (body: object = {}) => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { title: "Warm-up", day: "2027-07-11", at: "19:00", book: true, ...body });
    const one = async () => (await t.view(t.robin)).items[0];
    return { ...t, one, path: `${t.T}/items/${(await one()).id}` };
  };
  it("is firm unless said, and keeps what was said when something else changes", async () => {
    const t = await add();
    expect((await t.one()).status).toBe("firm");
    await t.robin.ok("PATCH", t.path, { status: "optional" });
    await t.robin.ok("PATCH", t.path, { title: "Warm-up show" });
    expect((await t.one()).status).toBe("optional");
    expect((await t.robin.call("PATCH", t.path, { status: "maybe" })).status).toBe(400);
  });
  it("is for planners to say, and only about something on a day", async () => {
    const t = await add();
    expect((await t.pat.call("PATCH", t.path, { status: "skipped" })).status).toBe(403);
    expect((await t.pat.call("POST", `${t.T}/items`, { title: "Kayaks", status: "optional" })).status).toBe(400);
    expect((await t.robin.call("POST", `${t.T}/items`, { title: "Kayaks", status: "optional" })).status).toBe(400);
  });
  it("goes back to firm with the ideas", async () => {
    const t = await add({ status: "skipped" });
    await t.robin.ok("PATCH", t.path, { day: null });
    await t.robin.ok("PATCH", t.path, { day: "2027-07-12" });
    expect((await t.one()).status).toBe("firm");
  });
  it("doesn't ask anyone to book or pick something skipped, and leaves it out of the calendar", async () => {
    const t = await add({ status: "skipped" });
    await t.robin.ok("POST", `${t.T}/items`, { title: "Dinner", day: "2027-07-11", at: "19:00" });
    const view = await t.view(t.robin);
    expect(toBook(view.items, "2027-03-01")).toEqual([]);
    expect(notPicked(view.items, ["robin", "pat"].map(guest))).toEqual([]);
    expect(yourDay(view.items, guest("pat"), view.people).mine).toHaveLength(2);
    expect((await t.robin.call("PUT", `${t.path}/booker`, { person: t.ids.robin })).status).toBe(409);
    const ics = async () => (await t.robin.raw("GET", `${t.T}/calendar.ics`)).text();
    expect(await ics()).not.toContain("Warm-up");
    await t.robin.ok("PATCH", t.path, { status: "probably_skipping" });
    expect(await ics()).toContain("Warm-up (probably skipping)");
    expect(toBook((await t.view(t.robin)).items, "2027-03-01")).toHaveLength(1);
  });
});
