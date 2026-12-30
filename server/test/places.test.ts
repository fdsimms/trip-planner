import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { type FindPlaces, foundIn, whichTowns } from "../src/places.ts";
import { canLookFor, type Found } from "../../shared/places.ts";
import type { TripView } from "../../shared/types.ts";

const spot = (name: string, lat: number, lng: number): Found => ({ name, named: true, address: "", whole: name, town: "", lat, lng });
const [LISBON, PORTO, LAGOS, LAGOS_NG] = [spot("Lisbon", 38.7, -9.1), spot("Porto", 41.1, -8.6), spot("Lagos", 37.1, -8.7), spot("Lagos", 6.5, 3.4)];

describe("looking for places", () => {
  it("reads what Geoapify answers, with an address by its first line", () => {
    const at = { lat: 41.1, lon: -8.6, city: "Porto" };
    expect(foundIn({ results: [
      { ...at, name: "Café Azul", result_type: "amenity", formatted: "Café Azul, Rua da Praia 12, Porto, Portugal", address_line1: "Café Azul", address_line2: "Rua da Praia 12, Porto, Portugal" },
      { ...at, result_type: "building", formatted: "Rua da Praia 12, Porto, Portugal", address_line1: "Rua da Praia 12", address_line2: "Porto, Portugal" },
      { name: "Nowhere", result_type: "amenity" },
    ] })).toEqual([
      { name: "Café Azul", named: true, address: "Rua da Praia 12, Porto, Portugal", whole: "Café Azul, Rua da Praia 12, Porto, Portugal", town: "Porto", lat: 41.1, lng: -8.6 },
      { name: "Rua da Praia 12", named: false, address: "Porto, Portugal", whole: "Rua da Praia 12, Porto, Portugal", town: "Porto", lat: 41.1, lng: -8.6 },
    ]);
    expect(foundIn({ error: "no" })).toEqual([]);
  });
  it("takes the towns that are closest to each other", () => {
    expect(whichTowns([[LISBON], [LAGOS_NG, LAGOS], []], [])).toEqual([LISBON, LAGOS, null]);
    expect(whichTowns([[LAGOS_NG, LAGOS]], [PORTO])).toEqual([LAGOS]);
    expect(whichTowns([[LAGOS_NG, LAGOS]], [])).toEqual([LAGOS_NG]);
  });
  it("only looks for words", () => {
    expect(["ca", "caf", "Café Azul", "https://maps.example.com/x", "41.1, -8.6", "12 Rua"].map(canLookFor)).toEqual([false, true, true, false, false, true]);
  });

  const asking = async (answers: Record<string, Found[]> = {}) => {
    const asked: Parameters<FindPlaces>[0][] = [];
    const t = await trip({ places: async (q) => { asked.push(q); return answers[q.text] ?? []; } });
    const find = (b: Parameters<typeof t.view>[0], text: string, day?: string) => b.call("POST", `${t.T}/places`, { text, day });
    return { ...t, asked, find };
  };

  it("looks near that day's stop first, and asks where a town is only once", async () => {
    const t = await asking({ Lisbon: [LISBON], Lagos: [LAGOS_NG, LAGOS], "cafe azul": [spot("Café Azul", 1, 1)] });
    for (const [name, firstDay, lastDay] of [["Lisbon", "2027-07-10", "2027-07-12"], ["Lagos", "2027-07-13", "2027-07-17"]]) await t.robin.ok("POST", `${t.T}/stops`, { name, firstDay, lastDay });
    expect((await t.find(t.pat, "cafe azul", "2027-07-14")).json.places).toHaveLength(1);
    expect(t.asked.at(-1)).toEqual({ text: "cafe azul", near: { lat: LAGOS.lat, lng: LAGOS.lng } });
    await t.find(t.pat, "Cafe Azul", "2027-07-14");
    await t.find(t.pat, "cafe azul", "2027-07-11");
    expect(t.asked.map((q) => [q.text, q.towns, q.near?.lat])).toEqual([["Lisbon", true, undefined], ["Lagos", true, undefined], ["cafe azul", undefined, LAGOS.lat], ["cafe azul", undefined, LISBON.lat]]);
  });
  it("looks near where they're sleeping, when that's on the map", async () => {
    const t = await asking();
    await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17", lat: 45.1, lng: -63.2, town: "" });
    await t.find(t.pat, "a bakery", "2027-07-12");
    expect(t.asked).toEqual([{ text: "a bakery", near: { lat: 45.1, lng: -63.2 } }]);
  });
  it("doesn't look near a place only planners can see", async () => {
    const t = await asking();
    await t.house({ shown: false, lat: 45.1, lng: -63.2, town: "" });
    await t.find(t.pat, "a bakery");
    await t.find(t.robin, "a bakery");
    expect(t.asked.map((q) => q.near)).toEqual([null, { lat: 45.1, lng: -63.2 }]);
  });
  it("asks nothing for a couple of letters or a link, or for someone who isn't on the trip", async () => {
    const t = await asking();
    expect([(await t.find(t.pat, "ca")).json, (await t.find(t.pat, "https://maps.example.com/abc")).json]).toEqual([{ places: [] }, { places: [] }]);
    expect((await t.find(t.browser(), "a bakery")).status).not.toBe(200);
    expect(t.asked).toEqual([]);
  });
  it("says so when it can't look, and isn't offered where it isn't set up", async () => {
    const t = await trip({ places: async () => { throw new Error("down"); } }), error = console.error;
    console.error = () => {};
    expect(await t.pat.call("POST", `${t.T}/places`, { text: "a bakery" })).toEqual({ status: 502, json: { error: "Couldn't look for places right now. You can still type the address." } });
    console.error = error;
    expect((await t.view(t.pat)).findsPlaces).toBe(true);
    const without = await trip();
    expect((await without.view(without.pat) as TripView).findsPlaces).toBe(false);
    expect((await without.pat.call("POST", `${without.T}/places`, { text: "a bakery" })).status).toBe(404);
  });
});
