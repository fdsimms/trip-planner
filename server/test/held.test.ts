import { expect, it } from "vitest";
import { trip } from "./helpers.ts";
import { canHold, withHeld } from "../../shared/held.ts";
import { reminder, toBook, waitingOn } from "../../shared/remind.ts";

const ID = "abcDEF123_-9";

it("shows what's waiting to be sent the way the server will save it", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/packing`, { title: "Bug spray" });
  await t.robin.ok("POST", `${t.T}/items`, { title: "Kayak" });
  const before = await t.view(t.pat);
  const held: { method: string; path: string; body: Record<string, unknown> }[] = [
    { method: "POST", path: "/packing", body: { id: ID, title: "Bread", buy: true, mine: false } },
    { method: "PATCH", path: `/packing/${ID}`, body: { packed: true } },
    { method: "PATCH", path: `/packing/${before.packing[0].id}`, body: { bring: true } },
    { method: "POST", path: "/costs", body: { id: ID, title: "Gas", cents: 5000, currency: "CAD", paidBy: before.me, split: [before.me, t.ids.lee] } },
    { method: "PUT", path: `/items/${before.items[0].id}/coming`, body: { coming: true } },
  ];
  held.push(
    { method: "POST", path: "/packing", body: { id: "own_abc12345", title: "Warm hat", everyone: true } },
    { method: "PATCH", path: "/packing/own_abc12345", body: { packed: true } },
    { method: "PATCH", path: `/packing/${before.packing[0].id}`, body: { everyone: true } },
  );
  for (const h of held) expect(canHold(h.method, h.path)).toBe(true);
  const guess = withHeld(before, held);
  for (const h of held) await t.pat.ok(h.method, t.T + h.path, h.body);
  expect(guess).toEqual(await t.view(t.pat));
});
it("shows a way there and a seat in a car the way the server will save them", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/cars`, { title: "The van", driver: t.ids.robin, seats: 4 });
  await t.robin.ok("PUT", `${t.T}/travel/${t.ids.robin}`, { way: "home", how: "train" });
  const before = await t.view(t.pat);
  const mine = `/travel/${t.ids.pat}`, car = `/cars/${before.cars[0].id}/riding`;
  for (const held of [
    [{ method: "PUT", path: mine, body: { way: "home", how: "bus", at: "", note: " AC 12 " } }, { method: "PUT", path: mine, body: { way: "there", how: "drive", at: "18:00", note: "", day: "2027-07-11" } }, { method: "PUT", path: car, body: { riding: true } }],
    [{ method: "PUT", path: mine, body: { way: "home", how: null } }, { method: "PUT", path: car, body: { riding: false } }],
  ]) {
    const was = await t.view(t.pat);
    for (const h of held) expect(canHold(h.method, h.path)).toBe(true);
    const guess = withHeld(was, held);
    // Sent twice, as a bad signal might.
    for (const h of [...held, ...held]) await t.pat.ok(h.method, t.T + h.path, h.body);
    expect(guess).toEqual(await t.view(t.pat));
  }
});
it("shows who's in a ride the way the server will save it, and doesn't hold a new one or that it's booked", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/items`, { kind: "taxi", airline: "Uber", to: "the harbor", day: "2027-07-11", at: "09:00", book: true });
  const before = await t.view(t.pat), path = `/items/${before.items[0].id}/coming`;
  for (const coming of [true, null]) {
    const was = await t.view(t.pat), held = { method: "PUT", path, body: { coming } };
    expect(canHold(held.method, held.path)).toBe(true);
    for (let n = 0; n < 2; n++) await t.pat.ok(held.method, t.T + held.path, held.body);
    expect(withHeld(was, [held])).toEqual(await t.view(t.pat));
  }
  expect([canHold("POST", "/items"), canHold("PATCH", `/items/${before.items[0].id}`), canHold("POST", "/taxis")]).toEqual([false, false, false]);
});

it("checks a job off, and adds one, the way the server will save it", async () => {
  const t = await trip();
  const { jobs } = await t.robin.ok("POST", `${t.T}/jobs`, { title: "Ask about parking", who: t.ids.pat });
  const held = [{ method: "PUT", path: `/jobs/${jobs[0].id}/done`, body: { done: true } }, { method: "POST", path: "/jobs", body: { id: ID, title: " Get firewood " } }];
  for (const b of [t.pat, t.robin]) {
    const was = await t.view(b), mine = b === t.pat ? held : held.map((h) => ({ ...h, body: h.method === "PUT" ? { done: false } : { ...h.body, id: "zzzDEF123_-9" } }));
    for (const h of mine) expect(canHold(h.method, h.path)).toBe(true);
    const guess = withHeld(was, mine);
    // Sent twice, as a bad signal might.
    for (const h of [...mine, ...mine]) await b.ok(h.method, t.T + h.path, h.body);
    expect(guess).toEqual(await t.view(b));
  }
});

it("adds something once, however many times a bad signal sends it", async () => {
  const t = await trip();
  const cost = { id: ID, title: "Gas", cents: 5000, currency: "CAD", paidBy: t.ids.pat, split: [t.ids.lee] };
  for (let i = 0; i < 2; i++) { await t.pat.ok("POST", `${t.T}/costs`, cost); await t.pat.ok("POST", `${t.T}/packing`, { id: ID, title: "Bread", buy: true }); }
  const v = await t.view(t.pat);
  expect([v.costs.length, v.packing.length]).toEqual([1, 1]);
});
it("shows a payback once when the other person had already marked it", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/costs`, { title: "Boat", cents: 4000, currency: "CAD", paidBy: t.ids.robin, split: [t.ids.pat] });
  const paid = { title: "Paid back", cents: 4000, currency: "CAD", paidBy: t.ids.pat, split: [t.ids.robin], payback: true };
  await t.robin.ok("POST", `${t.T}/costs`, paid);
  const before = await t.view(t.pat);
  const guess = withHeld(before, [{ method: "POST", path: "/costs", body: { ...paid, id: ID } }]);
  await t.pat.ok("POST", `${t.T}/costs`, { ...paid, id: ID });
  expect([guess, guess.costs.length]).toEqual([await t.view(t.pat), 2]);
});
it("doesn't hold an answer about a house, or a change to the plan", () => {
  for (const [m, p] of [["PUT", "/stays/x/answers"], ["POST", "/items"], ["PATCH", "/items/x"], ["DELETE", "/packing/x"], ["PATCH", ""], ["POST", "/cars"], ["DELETE", "/cars/x"], ["PATCH", "/jobs/x"], ["DELETE", "/jobs/x"], ["PUT", "/items/x/booked"], ["PUT", "/items/x/booker"]]) expect(canHold(m, p)).toBe(false);
});
it("lets only a planner say what needs booking, and forgets the day once it's booked", async () => {
  const t = await trip();
  expect((await t.pat.call("POST", `${t.T}/items`, { title: "Boat", book: true })).status).toBe(403);
  for (const [title, bookBy] of [["Car", "2027-06-01"], ["Boat", "2027-05-01"]]) await t.robin.ok("POST", `${t.T}/items`, { title, book: true, bookBy });
  const list = toBook((await t.view(t.robin)).items, "2027-03-01");
  expect(list.map((i) => i.title)).toEqual(["Boat", "Car"]);
  await t.robin.ok("PATCH", `${t.T}/items/${list[0].id}`, { book: false });
  expect((await t.view(t.robin)).items.find((i) => i.title === "Boat")).toMatchObject({ book: false, bookBy: null });
});
it("tells only a planner who hasn't answered a question, and never what anyone picked", async () => {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/questions`, { title: "Last night?", options: ["Airport", "Cabin"] });
  const seen = await t.view(t.robin);
  const pat = seen.people.find((p) => p.name === "Pat")!;
  expect([pat.unanswered, seen.questions[0].votes]).toEqual([1, null]);
  expect((await t.view(t.pat)).people.some((p) => "unanswered" in p)).toBe(false);
  expect(reminder(seen, pat, "2027-03-01", "LINK")).toBe("Hi Pat! When you get a chance, could you open our trip and say what you'd like in a place to stay and answer a quick question? This is your link: LINK");
  expect(waitingOn(seen, pat, "2027-07-18")).toEqual({ dates: 0, wants: false, spend: false, stays: [], questions: 0 });
});
