import { expect, it } from "vitest";
import { setup, trip } from "./helpers.ts";
import { bestFirst, datesLeft, holidayIn, holidayOn, MOST_CHOICES, spansIn, upsets, weeksOf } from "../../shared/when.ts";
import { rangeText } from "../../shared/dates.ts";
import { reminder, waitingOn } from "../../shared/remind.ts";
import type { DateChoice, TripView } from "../../shared/types.ts";

const WEEKENDS = [{ from: "2027-10-01", to: "2027-10-04" }, { from: "2027-10-08", to: "2027-10-11" }, { from: "2027-10-15", to: "2027-10-18" }];
/** A trip nobody has picked dates for, with three weekends to choose from. */
async function undated() {
  const s = setup();
  const [robin, pat] = [s.browser(), s.browser()];
  const { id } = await robin.ok("POST", "/trips", { title: "The lake", name: "Robin", others: ["Pat"] });
  const T = `/trips/${id}`;
  const v: TripView = await robin.ok("GET", T);
  await pat.ok("POST", "/enter", { token: v.people[1].token });
  const { dates }: TripView = await robin.ok("POST", `${T}/dates`, { choices: WEEKENDS, answerBy: "2027-08-01" });
  return { ...s, robin, pat, T, ids: dates.choices.map((c) => c.id), people: v.people };
}

it("lists every long weekend in a season, and trips of any other length", () => {
  expect(spansIn(5, 3, "2027-10-01", "2027-10-18")).toEqual(WEEKENDS);
  expect(spansIn(5, 3, "2027-10-01", "2027-10-17")).toHaveLength(2);
  expect(spansIn(6, 1, "2027-10-01", "2027-10-03")).toEqual([{ from: "2027-10-02", to: "2027-10-03" }]);
  expect(spansIn(6, 14, "2027-07-01", "2027-07-31")).toEqual([{ from: "2027-07-03", to: "2027-07-17" }, { from: "2027-07-10", to: "2027-07-24" }, { from: "2027-07-17", to: "2027-07-31" }]);
  expect(spansIn(0, 0, "2027-10-01", "2027-10-05")).toEqual([{ from: "2027-10-03", to: "2027-10-03" }]);
  expect(rangeText("2027-10-03", "2027-10-03")).toBe("October 3");
});
it("says when a weekend has a holiday in it", () => {
  expect(WEEKENDS.map(holidayIn)).toEqual(["", "Monday is Columbus Day", ""]);
  expect(holidayIn({ from: "2027-05-28", to: "2027-05-31" })).toBe("Monday is Memorial Day");
  expect(holidayIn({ from: "2028-05-26", to: "2028-05-29" })).toBe("Monday is Memorial Day");
  expect(holidayIn({ from: "2027-11-20", to: "2027-11-28" })).toBe("November 25 is Thanksgiving");
  expect(holidayIn({ from: "2027-12-30", to: "2028-01-02" })).toBe("Saturday is New Year's Day");
});
it("finds the holiday's day and the weeks to draw", () => {
  expect(holidayOn({ from: "2027-07-03", to: "2027-07-10" })).toEqual({ day: "2027-07-04", name: "Independence Day" });
  expect(holidayOn({ from: "2027-10-01", to: "2027-10-04" })).toBeUndefined();
  const days = weeksOf({ from: "2027-07-03", to: "2027-07-11" });
  expect([days[0], days.at(-1), days.length]).toEqual(["2027-06-27", "2027-07-17", 21]);
});
it("puts the dates the fewest people can't make first, and never counts silence as a yes", () => {
  const people = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const c = (id: string, said: string): DateChoice => ({ id, from: `2027-10-0${id}`, to: `2027-10-0${id}`, answers: [...said].flatMap((x, i) => (x === "-" ? [] : [{ personId: "abc"[i], answer: ({ w: "works", m: "maybe", n: "no" } as const)[x as "w"] }])) });
  expect(bestFirst([c("1", "wwn"), c("2", "---"), c("3", "wmm"), c("4", "ww-"), c("5", "wwm")], people).map((x) => x.id)).toEqual(["4", "5", "3", "2", "1"]);
});
it("starts without dates, asks everyone, and becomes a trip with days once some are picked", async () => {
  const t = await undated();
  let v: TripView = await t.pat.ok("GET", t.T);
  expect([v.startsOn, v.endsOn, v.dates.asking, v.dates.answerBy]).toEqual([null, null, true, "2027-08-01"]);
  expect(v.people.every((p) => !p.ready)).toBe(true);
  expect(waitingOn(v, v.people[1], "2027-06-01").dates).toBe(3);
  expect(reminder(v, v.people[1], "2027-06-01")).toContain("say which dates work for you");
  expect(reminder(v, v.people[1], "2027-06-01")).toContain("August 1");
  // No day can be planned yet, but ideas can be added.
  expect((await t.robin.call("POST", `${t.T}/items`, { title: "Swim", day: "2027-10-09" })).status).toBe(400);
  await t.robin.ok("POST", `${t.T}/items`, { title: "Swim" });
  v = await t.pat.ok("PUT", `${t.T}/dates/answers`, { answers: { [t.ids[0]]: "no", [t.ids[1]]: "works", [t.ids[2]]: "maybe" }, note: "Not before 6 on Fridays" });
  expect(datesLeft(v, v.people[1])).toEqual([]);
  // Everyone sees everyone's answers and notes: that's how a group settles on one.
  const r: TripView = await t.robin.ok("GET", t.T);
  expect(r.dates.choices[0].answers).toEqual([{ personId: v.me, answer: "no", by: null }]);
  expect(r.dates.notes).toEqual([{ personId: v.me, text: "Not before 6 on Fridays" }]);
  v = await t.robin.ok("POST", `${t.T}/dates/${t.ids[1]}/pick`, {});
  expect([v.startsOn, v.endsOn, v.dates.asking]).toEqual(["2027-10-08", "2027-10-11", false]);
  expect(datesLeft(v, v.people[1])).toEqual([]);
  expect((await t.pat.call("PUT", `${t.T}/dates/answers`, { answers: { [t.ids[1]]: "no" } })).status).toBe(409);
  v = await t.robin.ok("POST", `${t.T}/dates/again`, {});
  expect([v.startsOn, v.dates.asking]).toEqual(["2027-10-08", true]);
});
it("lets only planners add, take off and pick dates, and only on their own trip", async () => {
  const [t, other] = [await undated(), await trip()];
  for (const [m, p, b] of [["POST", "", { choices: WEEKENDS }], ["POST", "/again", {}], ["POST", `/${t.ids[0]}/pick`, {}], ["DELETE", `/${t.ids[0]}`, undefined]] as const) expect((await t.pat.call(m, `${t.T}/dates${p}`, b)).status).toBe(403);
  await other.robin.ok("POST", `${other.T}/dates`, { choices: WEEKENDS });
  const theirs = (await other.view(other.robin)).dates.choices[0].id;
  expect((await t.robin.call("POST", `${t.T}/dates/${theirs}/pick`, {})).status).toBe(404);
  expect((await t.pat.call("PUT", `${t.T}/dates/answers`, { answers: { [theirs]: "works" } })).status).toBe(404);
});
it("adds the same dates once, and stops at too many", async () => {
  const t = await undated();
  expect((await t.robin.call("POST", `${t.T}/dates`, { choices: WEEKENDS })).status).toBe(409);
  const many = spansIn(5, 2, "2028-01-01", "2028-07-01");
  expect((await t.robin.call("POST", `${t.T}/dates`, { choices: many })).status).toBe(400);
  const v: TripView = await t.robin.ok("POST", `${t.T}/dates`, { choices: [...many.slice(0, MOST_CHOICES - 3), WEEKENDS[0], many[0]] });
  expect(v.dates.choices).toHaveLength(MOST_CHOICES);
  expect(v.dates.answerBy).toBe("2027-08-01");
  await t.robin.ok("DELETE", `${t.T}/dates/${v.dates.choices.at(-1)!.id}`);
  expect((await t.robin.ok("POST", `${t.T}/dates`, { choices: [{ from: "2029-01-01", to: "2029-01-01" }], answerBy: "" })).dates.answerBy).toBe(null);
});
it("says what picking other dates would disturb, and puts plans outside them back with the ideas", async () => {
  const t = await trip();
  await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-13" });
  await t.robin.ok("POST", `${t.T}/items`, { title: "Kayak", day: "2027-07-11" });
  let v: TripView = await t.robin.ok("POST", `${t.T}/dates`, { choices: [{ from: "2027-07-12", to: "2027-07-19" }, { from: "2027-07-10", to: "2027-07-13" }] });
  // It keeps the dates it has until others are picked, a new name included.
  v = await t.robin.ok("PATCH", t.T, { title: "Coast", startsOn: v.startsOn, endsOn: v.endsOn });
  expect([v.startsOn, v.dates.asking]).toEqual(["2027-07-10", true]);
  const [fits, clash] = v.dates.choices;
  expect([upsets(v, fits), upsets(v, clash)].map((u) => [u.stays.length, u.plans])).toEqual([[0, 0], [1, 1]]);
  v = await t.robin.ok("POST", `${t.T}/dates/${clash.id}/pick`, {});
  expect(v.items[0].day).toBe(null);
});
