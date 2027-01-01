import { describe, expect, it } from "vitest";
import { plannedLines } from "../../shared/costs.ts";
import { ownLines, whatElse } from "../../shared/off.ts";
import { type Looker, partFacts, petRows, petTitle } from "../../shared/facts.ts";
import { compareCells, petCell } from "../../shared/parts.ts";
import { askHost, comingText, petDoubts, petGroups, petsOn, petsThere, theirPets } from "../../shared/pets.ts";
import { partsFor, standing, stayProblems } from "../../shared/rules.ts";
import type { Pet, Photo, Room, StayFacts } from "../../shared/types.ts";
import { partKey } from "../src/seen.ts";
import { BLANK } from "../src/stays.ts";
import { type Browser, NO_PET, guest, trip } from "./helpers.ts";

const biscuit: Pet = { id: "biscuit", name: "Biscuit", kind: "dog", color: 4, weight: { amount: 45, unit: "lb" }, note: "House-trained", good: false, people: ["kit", "lou"] };
const pet = (name: string, kind: Pet["kind"], people: string[], note = ""): Pet => ({ ...biscuit, id: name.toLowerCase(), name, kind, people, note });
const [kit, lou, noor] = ["Kit", "Lou", "Noor"].map((name) => ({ ...guest(name.toLowerCase()), name }));
const place = (facts: Partial<StayFacts> = {}): StayFacts => ({ ...BLANK, title: "Harbor cottage", currency: "USD", ...facts });
const people = [noor, kit, lou];
const says = (facts: Partial<StayFacts>, pets = [biscuit], who = "kit", name?: string) => {
  const theirs = theirPets(pets, people, who, name), about: Looker = { room: null, wants: null, mine: null, pets: theirs, today: "2027-03-01", rates: null, name }, { rows, notes } = partFacts("pets", place(facts), about);
  return { title: petTitle(theirs), rows: rows.map((r) => [r.label, r.value]), notes, off: rows.filter((r) => r.is === "off").map((r) => r.label), unknown: rows.filter((r) => r.is === "unknown").map((r) => r.label) };
};

describe("whether a pet can stay", () => {
  it("says the rules and who pays the fee", () => {
    expect(says({ pets: { dog: "yes" }, petRules: "One dog, up to 60 pounds.", petFeeCents: 7500 })).toEqual({ title: "Can Biscuit stay?", rows: [["Dogs allowed", "Yes"], ["Pet fee", "$75 USD"], ["Who pays it", "You and Lou"]], notes: ["One dog, up to 60 pounds."], off: [], unknown: [] });
    expect(says({ pets: { dog: "yes" }, petFeeCents: 0 }).rows).toEqual([["Dogs allowed", "Yes"], ["Pet fee", "None"]]);
    expect(says({ pets: { dog: "yes" }, petFeeCents: 7500 }, [{ ...biscuit, people: ["kit"] }]).rows[2]).toEqual(["Who pays it", "You"]);
  });
  it("says what isn't known, and never guesses it", () => {
    expect(says({})).toMatchObject({ rows: [["Dogs allowed", "Don't know yet"]], unknown: ["Dogs allowed"] });
    expect(says({ pets: { dog: "yes" } }).unknown).toEqual(["Pet fee"]);
    // A yes for dogs says nothing about a cat, and one rabbit's yes nothing about another pet.
    const three = [biscuit, pet("Miso", "cat", ["kit"]), pet("Clover", "other", ["kit"])];
    expect(says({ pets: { dog: "yes", clover: "no" }, petFeeCents: 0 }, three)).toMatchObject({ title: "Can Biscuit, Miso and Clover stay?", unknown: ["Cats allowed"], off: ["Clover allowed"] });
  });
  it("marks a no, and leaves out a fee nobody would pay", () => {
    expect(says({ pets: { dog: "no" }, petFeeCents: 7500 })).toMatchObject({ rows: [["Dogs allowed", "No"]], off: ["Dogs allowed"] });
  });
  it("says it about somebody a planner is answering for", () => {
    expect(says({ pets: { dog: "yes" }, petFeeCents: 7500 }, [biscuit], "kit", "Kit").rows[2]).toEqual(["Who pays it", "Kit and Lou"]);
    expect(JSON.stringify(says({ pets: { dog: "yes" } }, [{ ...biscuit, people: ["kit"] }], "kit", "Kit"))).not.toMatch(/\b[Yy]ou/);
  });
  it("is the same in the table that compares places", () => {
    const cell = (facts: Partial<StayFacts>) => petCell(place(facts), petGroups([biscuit])[0]);
    expect(cell({ pets: { dog: "yes" }, petFeeCents: 7500 })).toEqual({ text: "Allowed, for $75 USD", flag: null });
    expect(cell({ pets: { dog: "yes" }, petFeeCents: 0 }).text).toBe("Allowed, with no fee");
    expect(cell({ pets: { dog: "yes" } }).flag).toBe("unknown");
    expect(cell({ pets: { dog: "no" } })).toEqual({ text: "Not allowed", flag: "off" });
    expect(cell({})).toEqual({ text: "Don't know yet", flag: "unknown" });
    expect(Object.keys(compareCells(place(), null, null, null, null))).not.toContain("pets");
  });
  it("gives everyone who's reading the place's page the same facts", () => {
    expect(petRows(place({ pets: { dog: "yes" }, petFeeCents: 7500 }), petsThere([biscuit], people, "noor"), 2500).map((r) => r.value)).toEqual(["Yes", "$75 USD", "Kit and Lou", "$25 USD"]);
  });
});

describe("a weight limit", () => {
  const limit = (amount: number, unit: "lb" | "kg" = "lb") => ({ pets: { dog: "yes" as const }, petFeeCents: 0, petLimit: { amount, unit } });
  it("marks a pet that's over it, and only that", () => {
    expect(says(limit(60))).toMatchObject({ rows: [["Dogs allowed", "Yes"], ["Weight limit for each", "60 pounds"], ["Pet fee", "None"]], off: [], unknown: [] });
    expect(says(limit(45)).off).toEqual([]);
    expect(says(limit(40))).toMatchObject({ rows: [["Dogs allowed", "Yes"], ["Weight limit for each", "40 pounds"], ["Biscuit's weight", "45 pounds, over the limit"], ["Pet fee", "None"]], off: ["Biscuit's weight"] });
    // Where dogs can't stay, how heavy it is doesn't come into it.
    expect(says({ ...limit(40), pets: { dog: "no" } }).rows).toEqual([["Dogs allowed", "No"]]);
  });
  it("compares pounds with kilograms", () => {
    expect(says(limit(21, "kg")).off).toEqual([]);
    expect(says(limit(20, "kg")).rows[2]).toEqual(["Biscuit's weight", "About 20.4 kilograms, over the limit"]);
  });
  it("says when nobody has added what a pet weighs", () => {
    const light = { ...biscuit, weight: null };
    expect(says(limit(60), [light]).unknown).toEqual(["Biscuit's weight"]);
    expect(says({ pets: { dog: "yes" }, petFeeCents: 0 }, [light]).unknown).toEqual([]);
    // Whether dogs are allowed comes first. One that's over the limit can't stay either way.
    expect(says({ petLimit: { amount: 60, unit: "lb" } }, [light]).unknown).toEqual(["Dogs allowed"]);
    expect(says({ petLimit: { amount: 40, unit: "lb" } })).toMatchObject({ unknown: ["Dogs allowed"], off: ["Biscuit's weight"] });
    expect(petCell(place(limit(60)), petGroups([light])[0])).toEqual({ text: "Allowed up to 60 pounds", flag: "unknown" });
    expect(petCell(place(limit(40)), petGroups([biscuit])[0])).toEqual({ text: "Over the weight limit", flag: "off" });
    expect(petDoubts(place(limit(40)), people, [biscuit], "noor")).toEqual(["The limit is 40 pounds, and Biscuit is 45 pounds."]);
  });
  it("tells a planner about a booked place", () => {
    const stays = [{ ...place(limit(40)), id: "s", title: "Cedar loft", booked: true, shown: true, checkIn: "2027-07-10", checkOut: "2027-07-12", rooms: [] }];
    expect(stayProblems({ startsOn: "2027-07-10", endsOn: "2027-07-12", people, items: [], pets: [biscuit], stays }).map((p) => p.text)).toEqual(["Biscuit is over the weight limit at Cedar loft. The limit is 40 pounds, and Biscuit is 45 pounds."]);
  });
  it("asks again only when that changes what somebody saw", async () => {
    const t = await withDog(), h = await t.house(limit(60));
    await t.answer(t.pat, h, "pets");
    const weigh = (amount: number | null, unit = "lb") => t.lee.ok("PATCH", `${t.T}/pets/${t.dog}`, { weight: amount == null ? null : { amount, unit } });
    const stale = async () => (await t.stay(t.pat, h)).answers[0].stale;
    await weigh(50.25);
    expect([(await t.pets())[0].weight, await stale()]).toEqual([{ amount: 50.3, unit: "lb" }, false]);
    await weigh(70);
    expect(await stale()).toBe(true);
    await weigh(null);
    expect([(await t.pets())[0].weight, await stale()]).toEqual([null, true]);
    for (const weight of [{ amount: -3, unit: "lb" }, { amount: 5, unit: "stone" }, { amount: "5", unit: "lb" }]) expect((await t.lee.call("PATCH", `${t.T}/pets/${t.dog}`, { weight })).status).toBe(400);
    expect((await t.robin.call("PATCH", `${t.T}/stays/${h}`, { petLimit: { amount: 0, unit: "lb" } })).status).toBe(400);
    expect((await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { petLimit: null })).stays[0].petLimit).toBeNull();
  });
});

describe("words about pets", () => {
  it("counts them", () => {
    expect(comingText(3)).toBe("3 people coming");
    expect(comingText(3, [biscuit])).toBe("3 people and a dog coming");
    expect(comingText(1, [biscuit, biscuit, pet("Miso", "cat", [])])).toBe("1 person and 2 dogs and a cat coming");
    expect(comingText(3, [biscuit, pet("Clover", "other", [])])).toBe("3 people and 2 pets coming");
  });
  it("asks a host", () => {
    expect(askHost([biscuit])).toBe("Hi! We'd like to bring a dog. Biscuit weighs 45 pounds. House-trained. Can Biscuit stay, and is there a pet fee or a weight limit?");
  });
  it("says what's in the way before a place is booked", () => {
    expect(petDoubts(place({ pets: { dog: "no" } }), people, [biscuit], "noor")).toEqual(["Dogs aren't allowed, and Kit and Lou are bringing Biscuit."]);
    expect(petDoubts(place(), people, [biscuit], "kit")).toEqual(["We don't know if dogs are allowed, and you and Lou are bringing Biscuit."]);
    expect(petDoubts(place(), people, [{ ...biscuit, people: ["kit"] }], "noor")).toEqual(["We don't know if dogs are allowed, and Kit is bringing Biscuit."]);
    expect(petDoubts(place({ pets: { dog: "yes" } }), people, [biscuit], "noor")).toEqual([]);
    expect(petDoubts(place({ pets: { dog: "no" } }), [noor], [biscuit], "noor")).toEqual([]);
  });
  it("tells a planner about a booked place, only where the pet's people sleep", () => {
    const booked = (over: object) => ({ id: "s", title: "Cedar loft", booked: true, shown: true, checkIn: "2027-07-10", checkOut: "2027-07-12", who: [] as string[], rooms: [], pets: {}, petLimit: null, ...over });
    const check = (over: object) => stayProblems({ startsOn: "2027-07-10", endsOn: "2027-07-12", people, items: [], pets: [biscuit], stays: [booked(over)] });
    expect(check({ pets: { dog: "no" } })).toEqual([{ stayId: "s", text: "Biscuit can't stay at Cedar loft. Dogs aren't allowed.", title: "Biscuit can't stay at Cedar loft", facts: ["Dogs aren't allowed"], who: [] }]);
    expect(check({})[0]).toMatchObject({ title: "We don't know if Biscuit can stay at Cedar loft", facts: ["Nobody has added it yet."] });
    expect(check({ pets: { dog: "yes" } })).toEqual([]);
    expect(check({ booked: false })).toEqual([]);
    expect(check({ who: ["noor"], pets: { dog: "no" } }).some((p) => p.title.includes("Biscuit"))).toBe(false);
  });
});

describe("what an answer about a pet counts for", () => {
  const facts = { ...BLANK, title: "Blue house", around: "town", neighbors: "near", spot: "exact", aroundNote: "By the harbor", doorSteps: 3, stairsNote: "No rail", nearby: [{ what: "Bakery", minutes: 5, how: "walk" }], totalCents: 120000, cancelPolicy: "none", costNote: "Tax included", checkIn: "2027-07-10", checkOut: "2027-07-17" } as StayFacts;
  const three = ["a", "b", "c"].map(guest);
  const rooms: Room[] = [{ id: "r", name: "The front room", bed: "Queen", steps: 13, shower: "own", note: "", people: ["a"] }];
  const photos: Photo[] = [{ id: "p", kind: "road", roomId: null }, { id: "q", kind: "room", roomId: "r" }];
  it("leaves every answer given before there were pets as it was", () => {
    // What these came to before. A different one would ask everyone again about places they've been through.
    const was = { around: "5e552e4ac33c17a9", room: "0e3844ed2d2e208d", stairs: "7d720afbb10089da", nearby: "d1cce7dd9d084381", cost: "e349f682a3634da1" };
    const keys = (f: StayFacts, pets: Pet[]) => Object.fromEntries(NO_PET.map((p) => [p, partKey(p, { facts: f, rooms, photos, people: three, pets }, "a")]));
    expect(keys(facts, [])).toEqual(was);
    expect(keys({ ...facts, pets: { dog: "yes" }, petFeeCents: 7500, petRules: "One dog" }, [{ ...biscuit, people: ["a"] }])).toEqual(was);
    // A place saved before has none of it.
    const { pets: _p, petFeeCents: _f, petLimit: _l, petRules: _r, ...old } = facts;
    expect(keys(old as StayFacts, [])).toEqual(was);
  });
  it("is what was shown, and not what anybody is called", () => {
    const key = (over: Partial<StayFacts> = {}, pets = [biscuit], all = people, who = "kit") => partKey("pets", { facts: place({ pets: { dog: "yes" }, petFeeCents: 7500, ...over }), rooms: [], photos: [], people: all, pets }, who);
    const was = key();
    expect(key({}, [{ ...biscuit, name: "Rex", color: 1, note: "", good: true }])).toBe(was);
    expect(key({}, [biscuit], people.map((p) => ({ ...p, name: `${p.name} B` })))).toBe(was);
    expect(key({ pets: { dog: "yes", cat: "no" }, title: "Renamed", totalCents: 5 })).toBe(was);
    for (const [what, now] of [["a no", key({ pets: { dog: "no" } })], ["the fee", key({ petFeeCents: 8000 })], ["the rules", key({ petRules: "No sofas" })], ["another dog", key({}, [biscuit, pet("Rex", "dog", ["kit"])])], ["who pays", key({}, [{ ...biscuit, people: ["kit"] }])]] as const) expect(now, what).not.toBe(was);
    // Nobody is told about a fee where the pet can't stay, so a change to it isn't one they saw.
    expect(key({ pets: { dog: "no" } })).toBe(key({ pets: { dog: "no" }, petFeeCents: 9000 }));
  });
});

/** Pat and Lee are bringing a dog. */
async function withDog() {
  const t = await trip(), { pat, lee } = t.ids;
  const add = async (b: Browser, body: object): Promise<string> => { const had = (await t.view(b)).pets!.map((p) => p.id); return (await b.ok("POST", `${t.T}/pets`, body)).pets.find((p: Pet) => !had.includes(p.id)).id; };
  const id = await add(t.robin, { name: "Biscuit", kind: "dog", people: [pat, lee], weight: { amount: 45, unit: "lb" } });
  const pets = async (b: Browser = t.robin) => (await t.view(b)).pets!;
  return { ...t, dog: id, pets, add };
}

describe("pets on a trip", () => {
  it("are asked about only of whoever is bringing one, and only where they're staying", async () => {
    const t = await withDog(), { robin, pat, lee } = t.ids, h = await t.house({ pets: { dog: "yes" }, petFeeCents: 7500 });
    const seen = await t.stay(t.pat, h);
    expect([seen.petPeople, Object.keys(seen.keys)]).toEqual([[pat, lee], ["around", "room", "stairs", "nearby", "pets", "cost"]]);
    expect(Object.keys((await t.stay(t.robin, h)).keys)).toEqual([...NO_PET]);
    expect(partsFor(seen, robin)).toEqual(NO_PET);
    for (const p of NO_PET) await t.answer(t.pat, h, p);
    expect(standing(await t.stay(t.robin, h), t.people[1]).left).toEqual(["pets"]);
    expect((await t.answer(t.pat, h, "pets", "unsure", "Is the yard fenced?")).status).toBe(200);
    expect(standing(await t.stay(t.robin, h), t.people[1])).toMatchObject({ left: [], worries: [{ part: "pets", note: "Is the yard fenced?" }] });
    // Lee can't see what Pat said.
    expect((await t.stay(t.lee, h)).answers).toEqual([]);
    const no = await t.robin.call("PUT", `${t.T}/stays/${h}/answers`, { part: "pets", answer: "works", key: "x" });
    expect([no.status, no.json.error]).toEqual([409, "You aren't bringing a pet there, so there's nothing to answer."]);
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { who: [robin, pat] });
    expect((await t.stay(t.lee, h))?.keys.pets).toBeUndefined();
  });
  it("lets a planner answer for whoever is bringing one, and nobody else", async () => {
    const t = await withDog(), { pat } = t.ids, h = await t.house();
    await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { app: "no" });
    const key = (await t.stay(t.robin, h)).keysFor![pat].pets;
    expect((await t.robin.call("PUT", `${t.T}/stays/${h}/answers`, { part: "pets", answer: "no", note: "No yard", key, person: pat })).status).toBe(200);
    expect((await t.stay(t.robin, h)).answers[0]).toMatchObject({ personId: pat, part: "pets", by: t.ids.robin });
  });
  it("asks again when the rules change, and not when the pet is called something else", async () => {
    const t = await withDog(), h = await t.house({ pets: { dog: "yes" }, petFeeCents: 0 });
    await t.answer(t.pat, h, "pets");
    await t.answer(t.pat, h, "cost");
    const stale = async () => (await t.stay(t.pat, h)).answers.filter((a) => a.stale).map((a) => a.part);
    await t.pat.ok("PATCH", `${t.T}/pets/${t.dog}`, { name: "Rex", color: 2, note: "" });
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { pets: { cat: "no" } });
    expect(await stale()).toEqual([]);
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { pets: { dog: "no" } });
    expect(await stale()).toEqual(["pets"]);
    expect((await t.stay(t.robin, h)).pets).toEqual({ cat: "no", dog: "no" });
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { pets: { dog: "unknown" } });
    expect((await t.stay(t.robin, h)).pets).toEqual({ cat: "no" });
    expect((await t.robin.call("PATCH", `${t.T}/stays/${h}`, { petFeeCents: -1 })).status).toBe(400);
  });
  it("can be added by whoever is bringing one, and changed only by them and planners", async () => {
    const t = await withDog(), { robin, pat, lee } = t.ids, add = (b: Browser, body: object) => b.call("POST", `${t.T}/pets`, { name: "Miso", kind: "cat", ...body });
    expect((await add(t.pat, { people: [lee] })).status).toBe(403);
    expect((await add(t.pat, { people: [] })).json.error).toBe("Pick who's bringing Miso.");
    expect((await add(t.robin, { people: ["nobody"] })).status).toBe(400);
    expect((await add(t.robin, { people: [robin], kind: "horse" })).status).toBe(400);
    const cat = await t.add(t.robin, { name: "Miso", kind: "cat", people: [robin] });
    for (const [m, path, body] of [["PATCH", cat, { name: "Mine" }], ["DELETE", cat, undefined]] as const) expect((await t.pat.call(m, `${t.T}/pets/${path}`, body)).json.error).toBe("Only whoever is bringing Miso, or someone planning the trip, can change that.");
    await t.lee.ok("PATCH", `${t.T}/pets/${t.dog}`, { people: [pat] });
    expect((await t.pets(t.lee)).map((p) => [p.name, p.people])).toEqual([["Biscuit", [pat]], ["Miso", [robin]]]);
    expect((await t.lee.call("PATCH", `${t.T}/pets/${t.dog}`, { name: "Mine" })).status).toBe(403);
    await t.robin.ok("DELETE", `${t.T}/pets/${t.dog}`);
    expect((await t.pets()).map((p) => p.name)).toEqual(["Miso"]);
    expect((await t.pat.call("PATCH", `${t.T}/pets/${t.dog}`, {})).status).toBe(404);
  });
  it("gives each a color nobody has", async () => {
    const t = await withDog(), cat = await t.add(t.pat, { name: "Miso", kind: "cat", people: [t.ids.pat] });
    const v = await t.view(t.pat), all = [...v.people, ...v.pets!].map((x) => x.color);
    expect([v.pets!.find((p) => p.id === cat)!.name, new Set(all).size]).toEqual(["Miso", all.length]);
  });
  it("keeps other trips' pets out", async () => {
    const t = await withDog(), other = await t.robin.ok("POST", "/trips", { title: "Another", name: "Robin", others: [] });
    expect((await t.robin.call("PATCH", `/trips/${other.id}/pets/${t.dog}`, { name: "Taken" })).status).toBe(404);
    expect((await t.browser().call("PATCH", `${t.T}/pets/${t.dog}`, { name: "Taken" })).status).toBeGreaterThanOrEqual(401);
    expect((await t.view(t.robin)).pets).toHaveLength(1);
  });
  it("asks who's a good dog, and holds nothing up for it", async () => {
    const t = await withDog(), h = await t.house();
    await t.lee.ok("PUT", `${t.T}/pets/${t.dog}/good`, { good: true });
    expect((await t.pets(t.pat))[0].good).toBe(true);
    expect((await t.view(t.robin)).changes!.some((c) => c.what !== "pet" && c.what !== "stay")).toBe(false);
    await t.robin.ok("PUT", `${t.T}/pets/${t.dog}/good`, { good: false });
    expect([(await t.pets())[0].good, (await t.stay(t.robin, h)).answers]).toEqual([false, []]);
  });
  it("can be said to be able to come to something, or not", async () => {
    const t = await withDog(), add = (body: object) => t.robin.ok("POST", `${t.T}/items`, { title: "Boat", day: "2027-07-11", ...body });
    const id = (await add({ pets: { [t.dog]: "no", someone: "yes" } })).items.find((i: { title: string }) => i.title === "Boat").id;
    const said = async () => (await t.view(t.pat)).items.find((i) => i.id === id)!.pets;
    expect(await said()).toEqual({ [t.dog]: "no" });
    // A page from before there were pets sends nothing about them.
    await t.robin.ok("PATCH", `${t.T}/items/${id}`, { title: "Boat ride" });
    expect(await said()).toEqual({ [t.dog]: "no" });
    const v = await t.view(t.pat);
    expect(petsOn(v.items.find((i) => i.id === id)!, v.pets).map((x) => [x.pet.name, x.can])).toEqual([["Biscuit", false]]);
    await t.robin.ok("PATCH", `${t.T}/items/${id}`, { pets: { [t.dog]: "unknown" } });
    expect(await said()).toEqual({});
    expect((await t.robin.call("PATCH", `${t.T}/items/${id}`, { pets: { [t.dog]: "maybe" } })).status).toBe(400);
  });
});

describe("a pet fee", () => {
  const stayed = { booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17", totalCents: 90000, currency: "USD", pets: { dog: "yes" }, petFeeCents: 7500 };
  it("is for whoever is bringing the pet, and nobody else", async () => {
    const t = await withDog(), { robin, pat, lee } = t.ids, h = await t.house(stayed);
    const lines = async () => plannedLines(await t.view(t.robin)).map((l) => [l.title, l.cents, l.people, l.petFee]);
    expect(await lines()).toEqual([["Blue house", 90000, [robin, pat, lee], false], ["Pet fee at Blue house", 7500, [pat, lee], true]]);
    const pay = (body: object) => t.pat.ok("POST", `${t.T}/costs`, { title: "Blue house", currency: "USD", paidBy: pat, stayId: h, ...body });
    // Paying one of them leaves what's left of the other.
    await pay({ cents: 90000, split: [robin, pat, lee] });
    expect(await lines()).toEqual([["Pet fee at Blue house", 7500, [pat, lee], true]]);
    await pay({ cents: 7500, split: [pat, lee], petFee: true });
    expect(await lines()).toEqual([]);
    const cost = (await t.view(t.pat)).costs.find((c) => c.petFee)!;
    await t.pat.ok("PATCH", `${t.T}/costs/${cost.id}`, { cents: 5000 });
    expect(await lines()).toEqual([["Pet fee at Blue house", 2500, [pat, lee], true]]);
  });
  it("isn't there without a fee, a pet or a booking", async () => {
    const t = await withDog(), h = await t.house(stayed), count = async () => plannedLines(await t.view(t.robin)).filter((l) => l.petFee).length;
    expect(await count()).toBe(1);
    for (const [now, then] of [[{ petFeeCents: 0 }, { petFeeCents: 7500 }], [{ booked: false }, { booked: true }], [{ who: [t.ids.robin] }, { who: [] }]]) {
      await t.robin.ok("PATCH", `${t.T}/stays/${h}`, now);
      expect(await count(), JSON.stringify(now)).toBe(0);
      await t.robin.ok("PATCH", `${t.T}/stays/${h}`, then);
    }
    await t.robin.ok("DELETE", `${t.T}/pets/${t.dog}`);
    expect(await count()).toBe(0);
  });
});

describe("a pet whose person isn't coming", () => {
  it("isn't coming either when they were the only one, and is back once they are", async () => {
    const t = await withDog(), { pat, lee } = t.ids;
    await t.robin.ok("PATCH", `${t.T}/pets/${t.dog}`, { people: [pat] });
    expect(whatElse(await t.view(t.robin), t.people[1], "2027-03-01").filter((c) => c.kind === "pet")).toEqual([{ kind: "pet", title: "Biscuit isn't coming either", lines: ["Only Pat is bringing Biscuit"] }]);
    await t.robin.ok("DELETE", `${t.T}/people/${pat}`);
    expect(await t.pets()).toEqual([]);
    await t.robin.ok("POST", `${t.T}/people/${pat}/back`, {});
    expect((await t.pets()).map((p) => p.people)).toEqual([[pat]]);
    // With two, the other still brings it, and pays the fee.
    await t.robin.ok("PATCH", `${t.T}/pets/${t.dog}`, { people: [pat, lee] });
    await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17", currency: "USD", pets: { dog: "yes" }, petFeeCents: 7500 });
    expect(whatElse(await t.view(t.robin), t.people[1], "2027-03-01").filter((c) => c.kind === "pet" || c.kind === "cost")).toEqual([{ kind: "cost", title: "Lee pays all of the pet fee at Blue house", lines: ["It's $75"] }]);
    await t.robin.ok("DELETE", `${t.T}/people/${pat}`);
    expect((await t.pets()).map((p) => p.people)).toEqual([[lee]]);
    // Changed while Pat was off, and Pat is still down for it when they're back.
    await t.lee.ok("PATCH", `${t.T}/pets/${t.dog}`, { people: [lee], name: "Rex" });
    await t.robin.ok("POST", `${t.T}/people/${pat}/back`, {});
    expect((await t.pets())[0].people).toEqual([pat, lee]);
  });
  it("leaves nothing about pets for someone who isn't coming", async () => {
    const t = await withDog();
    await t.robin.ok("DELETE", `${t.T}/people/${t.ids.pat}`);
    const v = await t.view(t.pat);
    expect(JSON.stringify(v)).not.toContain("Biscuit");
    expect(ownLines(v.costs ?? [], t.ids.pat)).toEqual([]);
  });
});
