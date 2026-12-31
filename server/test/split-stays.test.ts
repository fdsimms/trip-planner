import { describe, expect, it } from "vitest";
import { leftOut, openNights, stayOn, stayProblems, waitingFor } from "../../shared/rules.ts";
import type { TripView } from "../../shared/types.ts";
import { trip, guest } from "./helpers.ts";

describe("splitting between places", () => {
  it("asks only the people staying there, and follows them", async () => {
    const t = await trip();
    const { robin, pat } = t.ids;
    const view = async (): Promise<TripView> => t.robin.ok("GET", t.T);
    const nights = { checkIn: "2027-07-10", checkOut: "2027-07-12", booked: true, shown: true, totalCents: 60000 };
    const house = await t.house(nights);
    const everyone = (await view()).people.map((p) => p.id);
    await t.answer(t.pat, house, "cost");
    const before = (await view()).stays[0];

    await t.robin.ok("PATCH", `${t.T}/stays/${house}`, { who: [robin] });
    let now = await view();
    // Pat no longer stays there: nothing waits for them, and they can't answer.
    expect(waitingFor(now.stays, guest(pat), false, { startsOn: now.startsOn, today: "2027-03-01" })).toEqual([]);
    expect((await t.pat.call("PUT", `${t.T}/stays/${house}/answers`, { part: "cost", answer: "works", key: before.keys.cost })).status).toBe(409);
    expect(stayOn(now.stays, "2027-07-10", guest(pat))).toBeUndefined();
    // The night is booked, and it says who it isn't booked for.
    expect(openNights(now)).not.toContain("2027-07-10");
    expect(leftOut(now).map((l) => [l.people.map((p) => p.name), l.nights])).toEqual([[["Pat", "Lee"], ["2027-07-10", "2027-07-11"]]]);
    expect(stayProblems(now).map((p) => p.text).join(" ")).toContain("Nowhere to sleep July 10 to 11: Pat, Lee.");

    // A second place for the others on the same nights isn't a double booking.
    await t.house({ ...nights, title: "The hotel", who: everyone.filter((p) => p !== robin) });
    now = await view();
    expect(stayProblems(now)).toEqual([]);
    expect(leftOut(now)).toEqual([]);
    expect(stayOn(now.stays, "2027-07-10", guest(pat))?.title).toBe("The hotel");
    expect(openNights(now)).not.toContain("2027-07-10");

    // Naming everyone is the same as everyone.
    await t.robin.ok("PATCH", `${t.T}/stays/${house}`, { who: everyone });
    now = await view();
    expect(now.stays[0].who).toEqual([]);
    expect(stayProblems(now).map((p) => p.text).join(" ")).toContain("both booked");
  });

  it("won't put someone in a room of a place they aren't staying at", async () => {
    const t = await trip();
    const { robin, pat } = t.ids;
    const house = await t.house({ rooms: [{ name: "Loft", shower: "own", people: [pat] }] });
    expect((await t.robin.call("PATCH", `${t.T}/stays/${house}`, { who: [robin] })).status).toBe(400);
    expect((await t.robin.call("PATCH", `${t.T}/stays/${house}`, { who: ["nobody"] })).status).toBe(400);
  });
});
