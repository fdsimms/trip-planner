import { describe, expect, it } from "vitest";
import { lookingPath } from "../../web/src/looking.ts";
import { trip } from "./helpers.ts";

async function looking() {
  const t = await trip();
  await t.pat.ok("POST", `${t.T}/packing`, { title: "Pat's socks", mine: true });
  await t.pat.ok("POST", `${t.T}/packing`, { title: "Bug spray" });
  await t.pat.ok("POST", `${t.T}/packing`, { title: "Towel", everyone: true });
  const towel = (await t.view(t.pat)).packing.find((p) => p.title === "Towel")!;
  await t.pat.ok("PATCH", `${t.T}/packing/${towel.id}`, { packed: true });
  await t.pat.ok("POST", `${t.T}/souvenirs`, { who: "Gran", what: "A mug", mine: true });
  await t.pat.ok("POST", `${t.T}/todos`, { title: "Call the vet" });
  await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { home: "12 Maple Lane" });
  await t.pat.ok("PUT", `${t.T}/calendar`, { on: true });
  await t.house({ title: "Secret cabin", shown: false });
  return { ...t, as: `${t.T}/as/${t.ids.pat}` };
}

describe("a planner looking at the trip as somebody else", () => {
  it("gets what that person gets, without what's theirs alone", async () => {
    const t = await looking();
    const v = await t.robin.ok("GET", t.as), own = await t.view(t.pat);
    expect(v).toMatchObject({ preview: true, me: t.ids.pat, stays: [], souvenirs: [], calendar: null, mine: { todos: [] } });
    expect(v.packing.map((p: { title: string }) => p.title)).toEqual(["Bug spray", "Towel"]);
    expect(v.packing.some((p: { packed: boolean }) => p.packed)).toBe(false);
    expect([v.token, v.news, v.home, v.warnings, v.people.some((p: { token?: string }) => p.token)]).toEqual([undefined, undefined, undefined, undefined, false]);
    for (const secret of ["socks", "Gran", "Call the vet", "Maple", "Secret cabin", own.calendar!]) expect(JSON.stringify(v)).not.toContain(secret);
    const changes = await t.robin.ok("GET", `${t.as}/changes`);
    for (const secret of ["socks", "Gran", "Call the vet", "Maple", "Secret cabin"]) expect(JSON.stringify(changes)).not.toContain(secret);
  });
  it("only reads: they aren't marked as having opened it", async () => {
    const t = await looking();
    const lee = `${t.T}/as/${t.ids.lee}`;
    t.db.prepare("UPDATE people SET joined_at = NULL WHERE id = ?").run(t.ids.lee);
    const before = JSON.stringify(t.db.prepare("SELECT * FROM people").all());
    await t.robin.ok("GET", lee);
    expect(JSON.stringify(t.db.prepare("SELECT * FROM people").all())).toBe(before);
  });
  it("is only for planners, and only as someone who uses the app and isn't planning", async () => {
    const t = await looking();
    expect((await t.lee.call("GET", t.as)).status).toBe(403);
    expect((await t.lee.call("GET", `${t.as}/changes`)).status).toBe(403);
    expect((await t.robin.call("GET", `${t.T}/as/${t.ids.robin}`)).status).toBe(404);
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { app: "no" });
    expect((await t.robin.call("GET", `${t.T}/as/${t.ids.lee}`)).status).toBe(404);
  });
  it("can't save from the app, and asks for nothing of the planner's own", () => {
    const at = { trip: "t1", person: "p1" };
    expect(lookingPath("GET", "/trips/t1", at)).toBe("/trips/t1/as/p1");
    expect(lookingPath("GET", "/trips/t1/changes", at)).toBe("/trips/t1/as/p1/changes");
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect(lookingPath(method, "/trips/t1/packing", at)).toBeNull();
    expect(lookingPath("GET", "/trips/t1/inbox", at)).toBeNull();
    expect(lookingPath("GET", "/rates", at)).toBe("/rates");
  });
});
