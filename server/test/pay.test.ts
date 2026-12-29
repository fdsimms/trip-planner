import { describe, expect, it } from "vitest";
import { payWays } from "../../shared/pay.ts";
import { trip } from "./helpers.ts";

describe("how to pay someone", () => {
  it("is shown to everyone on the trip, and changed only by its own person", async () => {
    const s = await trip();
    await s.pat.ok("PUT", `${s.T}/pay`, { venmo: "@pat-example", cashapp: "$patx", zelle: "555-0100", other: "  " });
    const of = async (b: typeof s.lee) => (await s.view(b)).people.find((p) => p.id === s.ids.pat)!.pay;
    expect(await of(s.lee)).toEqual({ venmo: "pat-example", cashapp: "patx", zelle: "555-0100" });
    expect(payWays(await of(s.lee)).map((w) => [w.text, w.url])).toEqual([["@pat-example", "https://venmo.com/u/pat-example"], ["$patx", "https://cash.app/$patx"], ["555-0100", null]]);
    // A planner changing somebody's would move other people's money, so there's no way to name anyone else.
    await s.robin.ok("PUT", `${s.T}/pay`, { person: s.ids.pat, id: s.ids.pat, venmo: "robin-example" });
    expect((await of(s.pat))!.venmo).toBe("pat-example");
    await s.pat.ok("PUT", `${s.T}/pay`, {});
    expect(await of(s.lee)).toEqual({});
  });

  it("takes only a name where it goes into an address", async () => {
    const s = await trip();
    for (const venmo of ["https://example.com/x", "pat?txn=pay", "a b"]) expect((await s.pat.call("PUT", `${s.T}/pay`, { venmo })).status).toBe(400);
    expect(payWays({ venmo: "a/../b" })[0].url).toBeNull();
  });
});
