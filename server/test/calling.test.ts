import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { foundIn, numberIn } from "../src/places.ts";
import { teller } from "../src/notify.ts";
import { callLink, isNumber, manyCountries, mapNumber, textLink } from "../../shared/calling.ts";
import { byLine, wordsOf } from "../../shared/changeWords.ts";
import { groupMessage } from "../../shared/tomorrow.ts";
import type { TripView } from "../../shared/types.ts";
import { type Browser, device, fakePush, HOST, trip } from "./helpers.ts";

const PATS = "902-555-0142", LEES = "902-555-0143", HOTEL = "+1 902-555-0118 ext. 5";

describe("a phone number", () => {
  it("is numbers, with an extension or without", () => {
    expect([PATS, HOTEL, "+44 (0)20 7946 0000", "030/901820", "112", "902.555.0142 x5"].map(isNumber)).toEqual([true, true, true, true, true, true]);
    expect(["", "call Sal", "(((", "12", "1-800-FLOWERS", "902-555-0142 or 0143", "1234567890123456789", "javascript:alert(1)"].map(isNumber)).toEqual([false, false, false, false, false, false, false, false]);
  });
  it("opens the phone's own calling and texting", () => {
    expect([callLink(PATS), textLink(PATS)]).toEqual(["tel:9025550142", "sms:9025550142"]);
    expect(["902-555-0118,5", "902-555-0118 #5", "902-555-0118 extension 5"].map(callLink)).toEqual(Array(3).fill("tel:9025550118,5"));
    expect([callLink(HOTEL), textLink(HOTEL)]).toEqual(["tel:+19025550118,5", "sms:+19025550118"]);
    expect([callLink("+44 (0)20 7946 0000"), callLink("(0)20 7946 0000")]).toEqual(["tel:+442079460000", "tel:02079460000"]);
  });
  it("comes from the map only when it can be used, and the first of several", () => {
    expect([mapNumber("+351 22 555 0100;+351 22 555 0101"), mapNumber("ask inside"), mapNumber(null)]).toEqual(["+351 22 555 0100", "", ""]);
    expect(numberIn({ features: [{ properties: { feature_type: "building" } }, { properties: { feature_type: "details", contact: { phone: PATS } } }] })).toBe(PATS);
    expect([numberIn({ features: [{ properties: {} }] }), numberIn({ error: "no" }), numberIn(null)]).toEqual(["", "", ""]);
  });
  it("needs its country code once the trip is in more than one country", () => {
    const t = (more: object) => ({ timeZone: "America/Halifax", timeChanges: [], zones: {}, ...more }) as unknown as TripView;
    expect(manyCountries(t({}))).toBe(false);
    expect(manyCountries(t({ timeChanges: [{ from: "2027-07-12", zone: "America/St_Johns" }] }))).toBe(false);
    expect(manyCountries(t({ timeChanges: [{ from: "2027-07-12", zone: "Europe/Lisbon" }] }))).toBe(true);
    // A flight from somewhere else, and a country there's no list of apps for.
    expect(manyCountries(t({ zones: { "f:from": "America/New_York" } }))).toBe(true);
    expect(manyCountries(t({ timeZone: "America/Jamaica", zones: { "f:from": "America/Halifax" } }))).toBe(true);
  });
});

describe("a person's number", () => {
  const going = async () => {
    const t = await trip(), P = (id: string) => `${t.T}/people/${id}`;
    const later = () => { t.clock.now = new Date(t.clock.now.getTime() + 60_000); };
    const put = async (b: Browser, id: string, phone: string) => { later(); return b.call("PATCH", P(id), { phone }); };
    const says = async (b: Browser) => { const v = await t.view(b); return v.changes!.map((c) => { const w = wordsOf(c, v, "2027-03-01"); return w && [w.title, ...w.lines, byLine(c, w.did, v)]; }); };
    const number = async (b: Browser, id: string) => { const p = (await t.view(b)).people.find((x) => x.id === id)!; return [p.phone, p.phoneBy]; };
    for (const b of [t.robin, t.pat, t.lee]) await b.ok("PUT", `${t.T}/news/seen`, { thing: "all", upTo: t.clock.now.toISOString() });
    return { ...t, P, put, says, number, later };
  };

  it("goes to everyone who's coming, and only its person and the planners hear who put it in", async () => {
    const t = await going(), { pat } = t.ids;
    expect((await t.put(t.robin, pat, ` ${PATS} `)).status).toBe(200);
    const by = { by: t.ids.robin, at: t.clock.now.toISOString() };
    expect([await t.number(t.pat, pat), await t.number(t.robin, pat), await t.number(t.lee, pat)]).toEqual([[PATS, by], [PATS, by], [PATS, undefined]]);
  });
  it("is told to them when a planner puts it in, and to nobody else", async () => {
    const t = await going(), { pat } = t.ids;
    await t.robin.ok("PATCH", t.P(t.ids.lee), { planner: true });
    await t.put(t.robin, pat, PATS);
    expect([await t.says(t.pat), await t.says(t.lee), await t.says(t.robin)]).toEqual([[["Robin added your phone number", "Everyone on the trip can see it", "Robin added it"]], [], []]);
    // The number itself isn't in what's written down, and nobody else is sent that it happened.
    expect(JSON.stringify(t.db.prepare("SELECT * FROM changes").all())).not.toContain("555");
    for (const b of [t.robin, t.lee]) expect(JSON.stringify(await b.ok("GET", `${t.T}/changes`))).not.toContain('"phone"');
    await t.put(t.lee, pat, LEES);
    expect(await t.says(t.pat)).toEqual([["Lee added your phone number", "Everyone on the trip can see it", "Lee added it"]]);
    await t.pat.ok("PUT", `${t.T}/news/seen`, { things: [pat], upTo: t.clock.now.toISOString() });
    await t.put(t.robin, pat, PATS);
    expect(await t.says(t.pat)).toEqual([["Robin changed your phone number", "Everyone on the trip can see it", "Robin changed it"]]);
    await t.pat.ok("PUT", `${t.T}/news/seen`, { things: [pat], upTo: t.clock.now.toISOString() });
    await t.put(t.robin, pat, "");
    expect(await t.says(t.pat)).toEqual([["Robin took your phone number off", "Robin took it off"]]);
  });
  it("is theirs once they've changed it, and nobody can put another one over it", async () => {
    const t = await going(), { pat } = t.ids;
    await t.put(t.robin, pat, PATS);
    await t.put(t.pat, pat, LEES);
    expect(await t.number(t.pat, pat)).toEqual([LEES, null]);
    expect(await t.says(t.pat)).toEqual([]);
    expect(await t.put(t.robin, pat, PATS)).toEqual({ status: 409, json: { error: "Pat added their own number, so only Pat can change it." } });
    // Saving the same one again is nothing.
    expect((await t.put(t.robin, pat, LEES)).status).toBe(200);
    expect(await t.number(t.pat, pat)).toEqual([LEES, null]);
    await t.put(t.pat, pat, "");
    expect(await t.number(t.robin, pat)).toEqual(["", null]);
  });
  it("can't be put in for somebody else by anyone but a planner, or be words", async () => {
    const t = await going();
    expect((await t.put(t.pat, t.ids.lee, LEES)).status).toBe(403);
    expect((await t.put(t.pat, t.ids.pat, "ask me")).json.error).toMatch(/only have numbers/);
  });
  it("isn't seen by anyone once they aren't coming, and they don't see anyone else's", async () => {
    const t = await going(), { pat, lee } = t.ids;
    await t.put(t.pat, pat, PATS);
    await t.put(t.lee, lee, LEES);
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Groceries", cents: 5000, currency: "CAD", paidBy: lee, split: [pat, lee] });
    await t.robin.ok("POST", `${t.P(pat)}/off`, {});
    for (const b of [t.robin, t.lee]) expect(JSON.stringify(await t.view(b))).not.toContain(PATS);
    expect(JSON.stringify(await t.view(t.pat))).not.toContain("902-555");
    // Being taken off and put back isn't news about their number.
    await t.robin.ok("POST", `${t.P(pat)}/back`, {});
    expect((await t.number(t.lee, pat))[0]).toBe(PATS);
    expect(JSON.stringify(await t.says(t.pat))).not.toContain("phone number");
  });
  it("isn't in a notification, an email, the calendar, the group's text, or with whoever only has the group's link", async () => {
    const phone = fakePush(), t = await trip({ push: phone.push }), tell = teller(t.db, { push: phone.push, send: async (m) => { t.mail.push(m); }, url: HOST, now: () => t.clock.now });
    // The first day, from noon where Pat's phone is, wherever this runs.
    const at = (hours: number) => { t.clock.now = new Date(Date.UTC(2027, 6, 10, 16 + hours)); };
    at(0);
    await t.pat.ok("PUT", `${t.T}/push`, device("pat"));
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { phone: PATS });
    await t.lee.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { phone: LEES });
    await t.robin.ok("POST", `${t.T}/items`, { kind: "eat", title: "Dinner", day: "2027-07-11", at: "18:00" });
    // Long enough after for what changed to be sent, and that evening's look at tomorrow.
    for (const hours of [1, 6, 9]) { at(hours); await tell(); }
    const pushed = phone.got(), v = await t.view(t.robin), { calendar } = await t.pat.ok("PUT", `${t.T}/calendar`, { on: true });
    const ics = await (await t.browser().raw("GET", `/calendar/${calendar}.ics`)).text();
    const text = groupMessage(v, { day: "2027-07-11", why: "travel" }), group = JSON.stringify(await t.browser().ok("POST", "/group", { token: t.token }));
    expect([pushed.length > 0, ics.includes("Dinner"), text.includes("Dinner")]).toEqual([true, true, true]);
    for (const said of [ics, text, group, JSON.stringify(pushed), JSON.stringify(t.mail)]) expect(said).not.toMatch(/555-01|phone number/);
  });
});

describe("a place's number", () => {
  it("goes to everyone who can see the place, and is changed the way its other details are", async () => {
    const t = await trip(), id = await t.house({ phone: HOTEL, booked: true }), hidden = await t.house({ title: "Red house", phone: PATS, shown: false });
    expect((await t.stay(t.lee, id)).phone).toBe(HOTEL);
    expect(JSON.stringify(await t.view(t.lee))).not.toContain(PATS);
    expect((await t.robin.call("PATCH", `${t.T}/stays/${hidden}`, { phone: "ring the bell" })).json.error).toMatch(/only have numbers/);
    await t.answer(t.lee, id, "around");
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { phone: LEES });
    // Nobody said yes to a phone number.
    expect((await t.stay(t.lee, id)).answers.map((a) => a.stale)).toEqual([false]);
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { arriveNote: "The red door" });
    expect((await t.stay(t.lee, id)).phone).toBe(LEES);
  });
  it("stays with something on the plan until it's changed", async () => {
    const t = await trip(), v = await t.robin.ok("POST", `${t.T}/items`, { kind: "eat", title: "Dinner", day: "2027-07-11", phone: HOTEL }), id = v.items[0].id;
    const now = async () => (await t.view(t.lee)).items.find((i) => i.id === id)!.phone;
    await t.robin.ok("PATCH", `${t.T}/items/${id}`, { at: "18:00" });
    expect(await now()).toBe(HOTEL);
    await t.robin.ok("PATCH", `${t.T}/items/${id}`, { phone: "" });
    expect(await now()).toBe("");
    expect((await t.robin.call("PATCH", `${t.T}/items/${id}`, { phone: "none" })).status).toBe(400);
  });
  it("is asked of the map once, for a place that was picked", async () => {
    const asked: string[] = [], t = await trip({ places: async () => [], numbers: async (id) => { asked.push(id); if (id === "deadbeef") throw new Error("down"); return HOTEL; } });
    const ask = async (b: Browser, id: unknown) => (await b.ok("POST", `${t.T}/places/number`, { id })).phone;
    expect([await ask(t.pat, "51320091"), await ask(t.robin, "51320091"), await ask(t.pat, "&apiKey=x"), await ask(t.pat, undefined)]).toEqual([HOTEL, HOTEL, "", ""]);
    const error = console.error;
    console.error = () => {};
    expect(await ask(t.pat, "deadbeef")).toBe("");
    console.error = error;
    expect(asked).toEqual(["51320091", "deadbeef"]);
    expect((await t.browser().call("POST", `${t.T}/places/number`, { id: "51320091" })).status).toBe(401);
    const without = await trip();
    expect(await without.pat.ok("POST", `${without.T}/places/number`, { id: "51320091" })).toEqual({ phone: "" });
  });
  it("has something to ask with only when the place has a name of its own", () => {
    const at = { lat: 41.1, lon: -8.6, place_id: "51ab" + "0".repeat(8), formatted: "Rua da Praia 12, Porto" };
    expect(foundIn({ results: [{ ...at, name: "Café Azul", result_type: "amenity" }, { ...at, result_type: "building", address_line1: "Rua da Praia 12" }] }).map((f) => f.id)).toEqual([at.place_id, undefined]);
  });
});

it("gives what was there before phone numbers none", () => {
  const db = openDb(":memory:");
  const of = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; dflt_value: string | null }[]).find((c) => c.name === "phone")?.dflt_value;
  expect([of("people"), of("items")]).toEqual(["''", "''"]);
});
