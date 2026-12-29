import { describe, expect, it } from "vitest";
import { PNG, trip } from "./helpers.ts";

describe("deleting a trip", () => {
  it("takes everything on it, and only a planner can", async () => {
    const t = await trip();
    const house = await t.house({ rooms: [{ name: "Loft", shower: "own", people: [t.ids.pat] }] });
    await t.robin.raw("POST", `${t.T}/stays/${house}/photos?kind=road`, PNG);
    await t.answer(t.pat, house, "around");
    await t.robin.ok("POST", `${t.T}/items`, { title: "Boat", day: "2027-07-11" });
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Gas", cents: 500, currency: "CAD", paidBy: t.ids.pat, split: [t.ids.robin] });
    await t.robin.ok("POST", `${t.T}/packing`, { title: "Cooler" });
    await t.robin.ok("POST", `${t.T}/questions`, { title: "Which?", options: ["A", "B"] });
    const other = await t.robin.ok("POST", "/trips", { title: "Another", name: "Robin" });

    expect((await t.pat.call("DELETE", t.T)).status).toBe(403);
    expect((await t.browser().call("DELETE", t.T)).status).toBe(401);
    await t.robin.ok("DELETE", t.T);

    expect((await t.pat.call("GET", t.T)).status).toBe(401);
    expect((await t.robin.ok("GET", "/trips")).trips.map((x: { id: string }) => x.id)).toEqual([other.id]);
    for (const table of ["people", "stays", "items", "costs", "packing", "questions"])
      expect(t.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE trip_id = ?`).get(t.id), table).toEqual({ n: 0 });
    for (const table of ["rooms", "photos", "answers"]) expect(t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get(), table).toEqual({ n: 0 });
  });
});
