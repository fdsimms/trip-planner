import { describe, expect, it } from "vitest";
import { isFor, legName, stopLegs } from "../../shared/legs.ts";

const stops = [
  { id: "b", name: "Gull Cove", firstDay: "2027-07-14", lastDay: "2027-07-17" },
  { id: "a", name: "Port Ellis", firstDay: "2027-07-10", lastDay: "2027-07-13" },
];
const legs = stopLegs(stops);
const item = (o: Partial<Parameters<typeof isFor>[1]>) => ({ kind: "flight" as const, day: "2027-07-10", from: "", to: "", at: null, until: null, daysLater: 0, ...o });
const found = (o: Partial<Parameters<typeof isFor>[1]>) => legs.filter((l) => isFor(l, item(o))).map((l) => l.key);

describe("legs from the stops", () => {
  it("goes to the first stop, between them, and home, in the order of their days", () => {
    expect(legs.map((l) => [l.title, l.day])).toEqual([["Getting to Port Ellis", "2027-07-10"], ["Port Ellis to Gull Cove", "2027-07-14"], ["Going home from Gull Cove", "2027-07-17"]]);
    expect(stopLegs(undefined)).toEqual([]);
  });
  it("finds an overnight flight that leaves the day before", () => {
    expect(found({ day: "2027-07-09", daysLater: 1, from: "Halifax", to: "Port Ellis" })).toEqual(["a"]);
  });
  it("finds a drive by its day, and not an activity", () => {
    expect(found({ kind: "drive", day: "2027-07-14" })).toEqual(["b"]);
    expect(found({ kind: "do", day: "2027-07-14" })).toEqual([]);
    expect(found({ kind: "car", day: "2027-07-14" })).toEqual([]);
  });
  it("leaves out something between two other places", () => {
    expect(found({ kind: "boat", day: "2027-07-14", from: "Seal Rock", to: "Tern Island" })).toEqual([]);
  });
  it("finds the flight home from another city, and the one there to another", () => {
    expect(found({ day: "2027-07-17", from: "Harbor City", to: "Halifax" })).toEqual(["home"]);
    expect(found({ day: "2027-07-10", from: "Halifax", to: "Harbor City" })).toEqual(["a"]);
    // Getting back to a stop on that day isn't going home.
    expect(found({ day: "2027-07-17", from: "Seal Rock", to: "Port Ellis" })).toEqual([]);
  });
  it("names them", () => {
    expect(legName("flight", "", "Port Ellis")).toBe("Fly to Port Ellis");
    expect(legName("train", "Gull Cove", "")).toBe("Train home from Gull Cove");
    expect(legName("drive", "Port Ellis", "Gull Cove")).toBe("Drive Port Ellis to Gull Cove");
  });
});
