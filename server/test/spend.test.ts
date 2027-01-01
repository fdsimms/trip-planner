import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { BLANK } from "../src/stays.ts";
import { compareCells } from "../../shared/parts.ts";
import { hotelPage, partFacts, type Looker } from "../../shared/facts.ts";
import { reminder, toAnswer, waitingOn } from "../../shared/remind.ts";
import type { Rates } from "../../shared/rates.ts";
import { beside, isSaid, lowest } from "../../shared/spend.ts";
import { nightsThere, spending, tooMuchFor, tooMuchRows } from "../../shared/spending.ts";
import type { Person, Spend, Stay, StayFacts, Stop, TripView, Wants } from "../../shared/types.ts";
import { differsText, onlyDifferent } from "../../shared/wants.ts";

const FOUR = { around: "town", neighbors: "fine", stairs: "fine", shower: "fine", more: "" } as const;
const upTo = (dollars: number, currency: "CAD" | "EUR" | "USD" = "CAD"): Spend => ({ max: dollars * 100, currency });
const RATES: Rates = { day: "2027-02-28", per: { USD: 1, CAD: 1.25, EUR: 0.8 } };
const mine = (dollars: number, nights = 7) => ({ cents: dollars * 100, nights, of: 7, uneven: false });
const someone = (id: string, name: string, spend?: Spend, more: Partial<Person> = {}) => ({ id, name, wants: spend ? { ...FOUR, spend } : null, arrives: null, leaves: null, ...more }) as Person;
const place = (more: Partial<StayFacts> = {}) => ({ ...BLANK, checkIn: "2027-07-10", checkOut: "2027-07-17", totalCents: 406000, currency: "CAD", ...more }) as StayFacts;

describe("a place beside what somebody can spend", () => {
  it("is about their own part, for each night they're there", () => {
    expect(beside(upTo(120), mine(1015), "CAD", null)).toMatchObject({ night: 14500, at: 14500, about: false, over: true });
    expect(beside(upTo(145), mine(1015), "CAD", null)).toMatchObject({ over: false });
    // Somebody who's there for 3 of the nights pays for 3.
    expect(beside(upTo(120), mine(300, 3), "CAD", null)).toMatchObject({ night: 10000, over: false });
  });
  it("says nothing without an amount, a price or dates", () => {
    for (const s of [undefined, "any", "private"] as const) expect(beside(s, mine(1015), "CAD", null)).toBeNull();
    expect(beside(upTo(120), null, "CAD", null)).toBeNull();
    expect(beside(upTo(120), mine(1015, 0), "CAD", null)).toBeNull();
  });
  it("is rough in another currency, and isn't guessed without rates", () => {
    expect(beside(upTo(100), mine(1015), "USD", RATES)).toMatchObject({ night: 14500, at: 18100, about: true, over: true });
    expect(beside(upTo(100), mine(1015), "USD", null)).toMatchObject({ night: 14500, at: null, over: false });
  });
  it("isn't an answer until an amount is typed", () => {
    expect([undefined, "any", "private", upTo(120), { max: 0, currency: "CAD" }].map((s) => isSaid(s as Spend))).toEqual([false, true, true, true, false]);
  });
});

describe("what they're shown about a place", () => {
  const looker = (spend: Spend | undefined, more: Partial<Looker> = {}): Looker => ({ room: null, wants: { ...FOUR, ...(spend ? { spend } : {}) } as Wants, mine: mine(1015), pets: null, today: "2027-03-01", rates: null, ...more });
  const asked = (spend: Spend | undefined, stay: Partial<StayFacts> = {}, more: Partial<Looker> = {}) => partFacts("cost", place(stay), looker(spend, more)).asked;
  it("has what they said, and what a night would be", () => {
    expect(asked(upTo(120))).toEqual([{ label: "Up to $120 a night", value: "$145", is: "off" }]);
    expect(asked(upTo(150))[0]).toMatchObject({ label: "Up to $150 a night", value: "$145" });
    expect(asked(upTo(150))[0].is ?? null).toBeNull();
    for (const s of [undefined, "any", "private"] as const) expect(asked(s)).toEqual([]);
    expect(asked(upTo(120), { totalCents: null }, { mine: null })).toEqual([{ label: "Up to $120 a night", value: "Don't know yet", is: "unknown" }]);
  });
  it("says about in another currency, and what the place says when there are no rates", () => {
    expect(asked(upTo(100), { currency: "USD" }, { rates: RATES })).toEqual([{ label: "Up to $100 CAD a night", value: "About $181 CAD", is: "off" }]);
    expect(asked(upTo(100), { currency: "USD" })).toEqual([{ label: "Up to $100 CAD a night", value: "$145 USD", is: "unknown" }]);
  });
  it("is on a hotel's one page too, and a night is beside their part", () => {
    expect(hotelPage({ ...place(), kind: "hotel", rooms: [], answers: [], photos: [] } as unknown as Stay, looker(upTo(120)), "a").asked.at(-1)).toMatchObject({ label: "Up to $120 a night", is: "off" });
    expect(partFacts("cost", place(), looker(undefined)).rows.slice(0, 2)).toEqual([{ label: "Your part", value: "$1,015 CAD", big: true }, { label: "For you, a night", value: "$145 CAD" }]);
    expect(partFacts("cost", place(), looker(undefined, { name: "Pat" })).rows[1].label).toBe("For Pat, a night");
    // One night is the same amount twice.
    expect(partFacts("cost", place(), looker(undefined, { mine: mine(145, 1) })).rows.map((r) => r.label)).not.toContain("For you, a night");
  });
  it("is yellow where places are compared", () => {
    const cell = (spend: Spend | undefined, m: Looker["mine"] = mine(1015)) => compareCells(place(), null, looker(spend).wants, m, null).cost;
    expect(cell(upTo(120))).toEqual({ text: "$1,015 CAD\n$145 a night", flag: "off" });
    expect(cell(upTo(150)).flag).toBeNull();
    expect(cell(undefined)).toEqual({ text: "$1,015 CAD\n$145 a night", flag: null });
    expect(cell(upTo(120), null)).toEqual({ text: "Don't know yet", flag: "unknown" });
  });
  it("is said in words where it's different at one stop, and only when it is", () => {
    expect(differsText({ spend: upTo(90) }, false)).toEqual(["Up to $90 CAD a night"]);
    expect([differsText({ spend: "private" }, false), differsText({ spend: "private" }, true)]).toEqual([["I'd rather not say what I can spend"], ["Would rather not say what they can spend"]]);
    expect(onlyDifferent({ spend: upTo(90) }, { spend: { currency: "CAD", max: 9000 } })).toEqual({});
  });
});

describe("what planners see", () => {
  const stops: Stop[] = [{ id: "c", name: "Gull Cove", firstDay: "2027-07-10", lastDay: "2027-07-12" }, { id: "h", name: "The hills", firstDay: "2027-07-13", lastDay: "2027-07-17" }];
  const view = (people: Person[], more: object = {}) => ({ people, me: "r", stops: [], startsOn: "2027-07-10", endsOn: "2027-07-17", ...more }) as unknown as TripView;
  it("is who said what, and the most that works for everyone", () => {
    const s = spending(view([someone("r", "Robin", upTo(150)), someone("p", "Pat", upTo(120)), someone("l", "Lee", "any"), someone("s", "Sam"), someone("k", "Kim", "private"), someone("b", "Bo", undefined, { app: "child" })]), "CAD", null);
    expect(s).toEqual({ currency: "CAD", rows: [
      { label: "Works for everyone so far", value: "$120 a night", big: true }, { label: "You", who: "r", value: "Up to $150" }, { label: "Pat", who: "p", value: "Up to $120" }, { label: "Lee", who: "l", value: "Any price" },
      { label: "Sam", who: "s", value: "Hasn't said", is: "unknown" }, { label: "Kim", who: "k", value: "Would rather not say" }] });
  });
  it("is settled once everyone has said, and nothing before anyone has", () => {
    expect(spending(view([someone("r", "Robin", "any"), someone("p", "Pat", upTo(120))]), "CAD", null)!.rows[0].label).toBe("Works for everyone");
    expect(spending(view([someone("r", "Robin", "any"), someone("p", "Pat", "any")]), "CAD", null)!.rows.map((r) => r.label)).toEqual(["You", "Pat"]);
    expect(spending(view([someone("r", "Robin"), someone("p", "Pat")]), "CAD", null)).toBeNull();
    expect(spending(view([someone("r", "Robin", upTo(90))]), "CAD", null)).toBeNull();
  });
  it("names every currency when there's more than one, and compares them roughly or not at all", () => {
    const people = [someone("r", "Robin", upTo(150)), someone("p", "Pat", upTo(80, "EUR"))];
    expect(spending(view(people), "CAD", RATES)).toMatchObject({ currency: null, rows: [{ value: "About $125 CAD a night" }, { value: "Up to $150 CAD" }, { value: "Up to 80 EUR" }] });
    expect(spending(view(people), "CAD", null)!.rows.map((r) => r.label)).toEqual(["You", "Pat"]);
    expect(lowest([upTo(90), "any", undefined], "EUR", null)).toEqual({ max: 9000, currency: "CAD", about: false });
  });
  it("has a line for a stop where somebody can spend something else", () => {
    const pat = { ...someone("p", "Pat", upTo(120)), wants: { ...FOUR, spend: upTo(120), at: { c: { spend: upTo(200) } } } } as Person;
    expect(spending(view([someone("r", "Robin", upTo(150)), pat], { stops }), "CAD", null)!.rows).toEqual([
      { label: "Works for everyone", value: "$120 a night", big: true }, { label: "Works for everyone in Gull Cove", value: "$150 a night" },
      { label: "You", who: "r", value: "Up to $150" }, { label: "Pat", who: "p", value: "Up to $120" }, { label: "Pat in Gull Cove", who: "p", value: "Up to $200" }]);
    expect([nightsThere(view([], { stops }), pat), nightsThere(view([], { stops }), pat, stops[0]), nightsThere(view([], { stops }), { ...pat, leaves: "2027-07-12" }), nightsThere(view([], { startsOn: null }), pat)]).toEqual([7, 3, 2, 0]);
  });
  it("says who a place is too much for while its price is typed", () => {
    const people = [someone("r", "Robin", upTo(150)), someone("p", "Pat", upTo(120)), someone("l", "Lee", "private"), someone("s", "Sam")];
    const over = (stay: Partial<StayFacts>, rates: Rates | null = null, all = people) => tooMuchFor(place({ who: [], ...stay }), all, [], rates);
    expect(tooMuchRows(over({}), "CAD", "r")).toEqual([{ label: "Each person, a night", value: "$145" }, { label: "Pat said", who: "p", value: "Up to $120" }]);
    expect(over({ totalCents: 300000 })).toEqual([]);
    expect([over({ totalCents: null }), over({ checkOut: null })]).toEqual([[], []]);
    // Only who's staying there counts, and it costs them more.
    expect(tooMuchRows(over({ who: ["r", "l"], totalCents: 406000 }), "CAD", "r")).toEqual([{ label: "Each person, a night", value: "$290" }, { label: "You said", who: "r", value: "Up to $150" }]);
    expect(tooMuchRows(over({ currency: "USD" }, RATES, people.slice(1)), "USD", "r")).toEqual([{ label: "Each person, a night", value: "$193.33 USD" }, { label: "In CAD", value: "About $242 CAD" }, { label: "Pat said", who: "p", value: "Up to $120 CAD" }]);
    expect(over({ currency: "USD" })).toEqual([]);
    // Somebody who comes later pays more a night, because there are fewer to split it.
    const late = [people[0], { ...people[1], wants: { ...FOUR, spend: upTo(1) } as Wants, leaves: "2027-07-12" }];
    expect(tooMuchRows(over({}, null, late), "CAD", "r").map((r) => r.label)).toEqual(["You, a night", "Pat, a night", "You said", "Pat said"]);
  });
});

describe("asking for it", () => {
  const saved = async (t: Awaited<ReturnType<typeof trip>>) => (await t.view(t.robin)).people[1].wants!;
  it("asks somebody who said the rest before, until they say, and only while there are nights to book", async () => {
    const t = await trip(), pat = t.ids.pat, me = async () => { const v = await t.view(t.pat); return waitingOn(v, v.people[1], "2027-03-01"); };
    expect(await me()).toMatchObject({ wants: true, spend: false });
    await t.pat.ok("PATCH", `${t.T}/people/${pat}`, { wants: FOUR });
    expect(await me()).toMatchObject({ wants: false, spend: true });
    const v = await t.view(t.robin);
    expect([v.people[1].ready, toAnswer(waitingOn(v, v.people[1], "2027-03-01"))]).toEqual([false, 1]);
    expect(reminder(v, v.people[1], "2027-03-01", "LINK")).toContain("say what you can spend on places to stay?");
    await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17" });
    expect((await me()).spend).toBe(false);
    await t.robin.ok("DELETE", `${t.T}/stays/${(await t.view(t.robin)).stays[0].id}`);
    await t.pat.ok("PATCH", `${t.T}/people/${pat}`, { spend: "private" });
    expect([(await me()).spend, (await t.view(t.lee)).people[1].ready, await saved(t)]).toEqual([false, true, { ...FOUR, spend: "private" }]);
  });
  it("keeps it when an old page saves the rest, and refuses what isn't an amount", async () => {
    const t = await trip(), path = `${t.T}/people/${t.ids.pat}`;
    expect((await t.pat.call("PATCH", path, { spend: "any" })).status).toBe(409);
    await t.pat.ok("PATCH", path, { wants: { ...FOUR, spend: upTo(120) } });
    await t.pat.ok("PATCH", path, { wants: { ...FOUR, stairs: "few" } });
    expect(await saved(t)).toEqual({ ...FOUR, stairs: "few", spend: upTo(120) });
    for (const spend of [{ max: 0, currency: "CAD" }, { max: -5, currency: "CAD" }, { max: 12.5, currency: "CAD" }, { max: 100, currency: "XXX" }, { max: 150, currency: "JPY" }, { currency: "CAD" }, "lots", null, 120]) expect((await t.pat.call("PATCH", path, { spend })).status).toBe(400);
    expect((await t.pat.call("PATCH", path, { wants: { ...FOUR, spend: { max: 0, currency: "CAD" } } })).status).toBe(400);
    expect((await saved(t)).spend).toEqual(upTo(120));
    expect((await t.lee.call("PATCH", path, { spend: "any" })).status).toBe(403);
  });
  it("lets a planner say it for somebody who said the rest, until they say it themselves", async () => {
    const t = await trip(), path = `${t.T}/people/${t.ids.pat}`, asks = async () => { const v = await t.view(t.pat); return waitingOn(v, v.people[1], "2027-03-01").spend; };
    expect((await t.robin.call("PATCH", path, { spend: "any" })).json.error).toContain("Say what Pat wants");
    await t.pat.ok("PATCH", path, { wants: FOUR });
    await t.robin.ok("PATCH", path, { spend: upTo(90) });
    expect([await saved(t), (await t.view(t.robin)).people[1].wantsBy]).toEqual([{ ...FOUR, spend: upTo(90), spendBy: t.ids.robin }, null]);
    // The group has an answer, and Pat is still asked.
    const v = await t.view(t.robin);
    expect([waitingOn(v, v.people[1], "2027-03-01").spend, await asks()]).toEqual([false, true]);
    // An old page that saves the rest doesn't make it Pat's own.
    await t.pat.ok("PATCH", path, { wants: { ...FOUR, more: "A kettle", spendBy: t.ids.pat } });
    expect(await saved(t)).toMatchObject({ more: "A kettle", spendBy: t.ids.robin });
    await t.pat.ok("PATCH", path, { spend: upTo(100) });
    expect([await saved(t), await asks()]).toEqual([{ ...FOUR, more: "A kettle", spend: upTo(100) }, false]);
    expect((await t.robin.call("PATCH", path, { spend: "any" })).status).toBe(409);
  });
  it("is part of what a planner said when they said all of it, and never asked of a child", async () => {
    const t = await trip(), path = `${t.T}/people/${t.ids.pat}`;
    await t.robin.ok("PATCH", path, { wants: { ...FOUR, spend: "any" } });
    await t.robin.ok("PATCH", path, { spend: upTo(90) });
    expect(await saved(t)).toEqual({ ...FOUR, spend: upTo(90) });
    // Pat hasn't said any of it, so all of it is what's asked, and a page from before that leaves it out takes the planner's with it.
    expect((await t.pat.call("PATCH", path, { spend: "any" })).status).toBe(409);
    await t.pat.ok("PATCH", path, { wants: FOUR });
    expect(await saved(t)).toEqual(FOUR);
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { app: "child" });
    expect((await t.robin.call("PATCH", `${t.T}/people/${t.ids.lee}`, { spend: "any" })).status).toBe(409);
  });
  it("can be something else at one stop, and goes when it's the same again", async () => {
    const t = await trip(), path = `${t.T}/people/${t.ids.pat}`;
    const id = (await t.robin.ok("POST", `${t.T}/stops`, { name: "Gull Cove", firstDay: "2027-07-10", lastDay: "2027-07-12" }) as TripView).stops![0].id;
    await t.pat.ok("PATCH", path, { wants: { ...FOUR, spend: upTo(120), at: { [id]: { spend: upTo(200), stairs: "fine" } } } });
    expect((await saved(t)).at).toEqual({ [id]: { spend: upTo(200) } });
    await t.pat.ok("PATCH", path, { spend: upTo(200) });
    expect(await saved(t)).toEqual({ ...FOUR, spend: upTo(200) });
  });
});
