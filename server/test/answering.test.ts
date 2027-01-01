import { describe, expect, it } from "vitest";
import { NO_PET, setup, trip } from "./helpers.ts";
import { type Part, type TripView } from "../../shared/types.ts";
import { datesLeft } from "../../shared/when.ts";
import { toAnswer, waitingOn } from "../../shared/remind.ts";
import { everyoneHappy, share, standing } from "../../shared/rules.ts";
import { plannedLines } from "../../shared/costs.ts";
import { withHeld } from "../../shared/held.ts";
import { partFacts } from "../../shared/facts.ts";
import { partTitle } from "../../shared/parts.ts";

const WANTS = { around: "either", neighbors: "fine", stairs: "few", shower: "fine", more: "a quiet room", spend: "any" };
const person = (v: TripView, id: string) => v.people.find((p) => p.id === id)!;
/** Robin plans the trip. Pat is the one who's asked. */
async function asking() {
  const t = await trip();
  await t.robin.ok("POST", `${t.T}/dates`, { choices: [{ from: "2027-07-03", to: "2027-07-10" }, { from: "2027-07-10", to: "2027-07-17" }] });
  const v = await t.robin.ok("POST", `${t.T}/questions`, { title: "How should we do dinners?", options: ["Together", "In turns"] }) as TripView;
  const [q, dates] = [v.questions[0].id, v.dates.choices.map((c) => c.id)];
  const house = await t.house({ totalCents: 90000, currency: "USD" });
  /** Robin goes through some parts with somebody. */
  const through = async (who: string, parts: readonly Part[] = NO_PET, answer = "works", note = "") => {
    for (const part of parts) {
      const key = (await t.view(t.robin)).stays[0].keysFor?.[who]?.[part];
      const r = await t.robin.call("PUT", `${t.T}/stays/${house}/answers`, { part, answer, note, key, person: who });
      if (r.status !== 200) return r;
    }
    return { status: 200 };
  };
  return { ...t, q, dates, house, through };
}
const all = (t: { dates: string[] }, answer: string) => Object.fromEntries(t.dates.map((id) => [id, answer]));

describe("a planner answering for someone", () => {
  it("saves everything they were asked, and says who gave it to everyone who's shown it", async () => {
    const t = await asking(), pat = t.ids.pat;
    await t.robin.ok("PUT", `${t.T}/dates/answers`, { answers: all(t, "works"), person: pat });
    await t.robin.ok("PUT", `${t.T}/questions/${t.q}/vote`, { option: 1, person: pat });
    await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { wants: WANTS });
    expect((await t.through(pat)).status).toBe(200);
    const r = await t.view(t.robin);
    expect(r.dates.choices[0].answers).toEqual([{ personId: pat, answer: "works", by: t.ids.robin }]);
    expect(r.questions[0].said).toEqual([{ personId: pat, by: t.ids.robin, option: 1 }]);
    expect(person(r, pat)).toMatchObject({ wants: WANTS, wantsBy: t.ids.robin, ready: true });
    expect(r.stays[0].answers.map((a) => a.by)).toEqual(NO_PET.map(() => t.ids.robin));
    // The group isn't waiting for them anymore.
    expect(toAnswer(waitingOn(r, person(r, pat), "2027-03-01"))).toBe(0);
    await t.lee.ok("PUT", `${t.T}/questions/${t.q}/vote`, { option: 0 });
    const lee = await t.view(t.lee);
    expect(lee.dates.choices[0].answers[0].by).toBe(t.ids.robin);
    expect(lee.questions[0].votes).toContainEqual({ personId: pat, option: 1, by: t.ids.robin });
  });
  it("still asks them, and lets their own answers replace the planner's", async () => {
    const t = await asking(), pat = t.ids.pat;
    await t.robin.ok("PUT", `${t.T}/dates/answers`, { answers: all(t, "works"), person: pat });
    await t.robin.ok("PUT", `${t.T}/questions/${t.q}/vote`, { option: 1, person: pat });
    await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { wants: WANTS });
    await t.through(pat);
    let v = await t.view(t.pat);
    expect(datesLeft(v, person(v, pat))).toHaveLength(2);
    expect(waitingOn(v, person(v, pat), "2027-03-01")).toMatchObject({ dates: 2, wants: true, questions: 1, stays: [{ id: t.house }] });
    expect(v.questions[0]).toMatchObject({ mine: null, forYou: { by: t.ids.robin, option: 1 }, votes: null });
    await t.pat.ok("PUT", `${t.T}/dates/answers`, { answers: { [t.dates[0]]: "no" } });
    await t.pat.ok("PUT", `${t.T}/questions/${t.q}/vote`, { option: 0 });
    await t.pat.ok("PATCH", `${t.T}/people/${pat}`, { wants: { ...WANTS, stairs: "fine" } });
    await t.answer(t.pat, t.house, "cost", "no", "too much");
    v = await t.view(t.robin);
    expect(v.dates.choices.map((c) => c.answers)).toEqual([[{ personId: pat, answer: "no", by: null }], [{ personId: pat, answer: "works", by: t.ids.robin }]]);
    expect(v.questions[0].said).toEqual([{ personId: pat, by: null, option: null }]);
    expect(person(v, pat).wantsBy).toBeNull();
    expect(standing(v.stays[0], person(v, pat)).worries).toMatchObject([{ part: "cost", answer: "no", by: null }]);
  });
  it("never changes what they answered themselves", async () => {
    const t = await asking(), pat = t.ids.pat;
    await t.pat.ok("PUT", `${t.T}/dates/answers`, { answers: { [t.dates[0]]: "no" } });
    await t.pat.ok("PUT", `${t.T}/questions/${t.q}/vote`, { option: 0 });
    await t.pat.ok("PATCH", `${t.T}/people/${pat}`, { wants: WANTS });
    const { keysFor } = (await t.view(t.robin)).stays[0];
    await t.answer(t.pat, t.house, "cost", "no");
    const refused = [
      // One they answered and one they didn't: neither is saved.
      await t.robin.call("PUT", `${t.T}/dates/answers`, { answers: { [t.dates[1]]: "works", [t.dates[0]]: "works" }, person: pat }),
      await t.robin.call("PUT", `${t.T}/questions/${t.q}/vote`, { option: 1, person: pat }),
      await t.robin.call("PATCH", `${t.T}/people/${pat}`, { wants: { ...WANTS, stairs: "fine" } }),
      await t.robin.call("PUT", `${t.T}/stays/${t.house}/answers`, { part: "cost", answer: "works", key: keysFor![pat].cost, person: pat }),
    ];
    for (const r of refused) expect([r.status, r.json.error]).toEqual([409, "Pat already answered that, so only Pat can change it."]);
    const v = await t.view(t.robin);
    expect(v.dates.choices.map((c) => c.answers.map((a) => a.answer))).toEqual([["no"], []]);
    expect(person(v, pat).wants).toEqual(WANTS);
    // The part they answered isn't offered, and the rest is.
    expect(Object.keys(v.stays[0].keysFor![pat])).toEqual(NO_PET.filter((p) => p !== "cost"));
    expect((await t.through(pat, ["around"])).status).toBe(200);
  });
  it("can answer about what changed since they looked", async () => {
    const t = await asking(), pat = t.ids.pat;
    await t.answer(t.pat, t.house, "cost", "no", "too much");
    await t.robin.ok("PATCH", `${t.T}/stays/${t.house}`, { totalCents: 60000 });
    expect((await t.through(pat, ["cost"])).status).toBe(200);
    expect((await t.view(t.robin)).stays[0].answers).toMatchObject([{ part: "cost", answer: "works", by: t.ids.robin, stale: false }]);
    // Once that person has said it again, it's theirs, and the planner isn't sent what it takes to answer it.
    await t.answer(t.pat, t.house, "cost");
    expect((await t.view(t.robin)).stays[0].keysFor![pat].cost).toBeUndefined();
  });
  it("answers about what that person would be shown, not what the planner is", async () => {
    const t = await asking();
    await t.robin.ok("PATCH", `${t.T}/stays/${t.house}`, { rooms: [{ name: "Attic", bed: "Queen", steps: 14, shower: "shared", people: [t.ids.pat] }] });
    const s = (await t.view(t.robin)).stays[0];
    expect(s.keysFor![t.ids.pat].room).not.toBe(s.keys.room);
    expect((await t.robin.call("PUT", `${t.T}/stays/${t.house}/answers`, { part: "room", answer: "works", key: s.keys.room, person: t.ids.pat })).status).toBe(409);
    const about = { room: s.rooms[0], wants: { ...WANTS, shower: "own" } as never, mine: share(s, (await t.view(t.robin)).people, t.ids.pat), pets: null, today: "2027-03-01", rates: null, name: "Pat" };
    expect([partTitle("room", s.kind, "Pat"), partFacts("room", s, about).rows[0]]).toEqual(["Pat's bedroom", { label: "Room", value: "Attic" }]);
    expect(NO_PET.map((p) => JSON.stringify([partTitle(p, s.kind, "Pat"), partFacts(p, s, about), partFacts(p, s, { ...about, room: null })])).join()).not.toMatch(/\b[Yy]ou/);
  });
  it("is only for planners, and only for someone who's staying in a place everyone can see", async () => {
    const t = await asking(), lee = t.ids.lee;
    const key = (await t.view(t.robin)).stays[0].keysFor![lee].cost;
    for (const [m, p, b] of [["PUT", "/dates/answers", { answers: all(t, "works"), person: lee }], ["PUT", `/questions/${t.q}/vote`, { option: 0, person: lee }], ["PATCH", `/people/${lee}`, { wants: WANTS }], ["PATCH", `/people/${lee}`, { app: "no" }], ["PUT", `/stays/${t.house}/answers`, { part: "cost", answer: "works", key, person: lee }]] as const) expect((await t.pat.call(m, t.T + p, b)).status, p).toBe(403);
    // The note about dates is in somebody's own words.
    expect((await t.robin.call("PUT", `${t.T}/dates/answers`, { answers: {}, note: "Hi", person: lee })).status).toBe(403);
    await t.robin.ok("PATCH", `${t.T}/stays/${t.house}`, { who: [t.ids.robin] });
    expect((await t.robin.call("PUT", `${t.T}/stays/${t.house}/answers`, { part: "cost", answer: "works", key, person: lee })).json.error).toContain("Lee isn't staying there");
    await t.robin.ok("PATCH", `${t.T}/stays/${t.house}`, { who: [], shown: false });
    expect((await t.robin.call("PUT", `${t.T}/stays/${t.house}/answers`, { part: "cost", answer: "works", key, person: lee })).status).toBe(409);
  });
  it("opens nothing for that person that waits for their own answers", async () => {
    const t = await asking();
    await t.through(t.ids.pat);
    await t.through(t.ids.lee);
    for (const p of NO_PET) await t.answer(t.robin, t.house, p);
    await t.robin.ok("POST", `${t.T}/comments`, { stayId: t.house, text: "the porch is crooked" });
    expect(JSON.stringify(await t.view(t.pat))).not.toContain("crooked");
    for (const p of NO_PET) await t.answer(t.pat, t.house, p);
    expect(JSON.stringify(await t.view(t.pat))).toContain("crooked");
  });
  it("isn't news to the planner who gave it, and says who gave it to the others", async () => {
    const t = await asking();
    const { people } = await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { planner: true }) as TripView;
    expect(people[2].planner).toBe(true);
    t.db.exec("INSERT INTO accounts (id, email, created_at) VALUES ('a-lee', 'lee@example.com', '')");
    t.db.prepare("UPDATE people SET account_id = 'a-lee' WHERE id = ?").run(t.ids.lee);
    await t.robin.ok("PUT", `${t.T}/dates/answers`, { answers: all(t, "works"), person: t.ids.pat });
    await t.through(t.ids.pat, ["stairs"], "no", "her knee");
    expect((await t.view(t.robin)).news).toEqual([]);
    const news = (await t.view(t.lee)).news!;
    expect(news.map((n) => [n.kind, n.personId, n.by]).sort()).toEqual([["dates", t.ids.pat, t.ids.robin], ["stay", t.ids.pat, t.ids.robin]]);
    expect(t.mail.map((m) => [m.to, m.subject.includes("Pat"), m.text.includes("Robin answered for Pat.")])).toEqual([["lee@example.com", true, true]]);
  });
  it("can say they're bringing something, with or without a signal", async () => {
    const t = await asking(), pat = t.ids.pat;
    const v = await t.robin.ok("POST", `${t.T}/packing`, { title: "Folding chairs" }) as TripView, id = v.packing[0].id;
    const change = { method: "PATCH", path: `/packing/${id}`, body: { bring: true, person: pat } };
    const after = await t.robin.ok("PATCH", t.T + change.path, change.body) as TripView;
    expect(withHeld(v, [change]).packing).toEqual(after.packing);
    expect(after.packing[0].broughtBy).toBe(pat);
    expect((await t.lee.call("PATCH", `${t.T}/packing/${id}`, { bring: false, person: pat })).status).toBe(403);
  });
});

describe("someone who doesn't use the app", () => {
  it("is down as using it as soon as they open the trip, or plan it", async () => {
    const t = await trip();
    const app = async (id: string) => person(await t.view(t.robin), id).app;
    for (const id of [t.ids.pat, t.ids.lee]) await t.robin.ok("PATCH", `${t.T}/people/${id}`, { app: "no" });
    expect(await app(t.ids.pat)).toBe("no");
    expect(person(await t.view(t.pat), t.ids.pat).app).toBe("yes");
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { planner: true });
    expect(await app(t.ids.lee)).toBe("yes");
    expect((await t.robin.call("PATCH", `${t.T}/people/${t.ids.lee}`, { app: "no" })).status).toBe(409);
    expect((await t.robin.call("PATCH", `${t.T}/people/${t.ids.pat}`, { app: "maybe" })).status).toBe(400);
  });
});

describe("a child", () => {
  it("isn't asked anything, and nobody waits for them", async () => {
    const t = await asking(), pat = t.ids.pat;
    await t.pat.ok("PUT", `${t.T}/questions/${t.q}/vote`, { option: 0 });
    await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { app: "child" });
    let v = await t.view(t.pat);
    // Looking doesn't change it, and there's nothing for them to do.
    expect(person(v, pat)).toMatchObject({ app: "child", ready: true });
    expect(toAnswer(waitingOn(v, person(v, pat), "2027-03-01"))).toBe(0);
    expect((await t.pat.call("PUT", `${t.T}/questions/${t.q}/vote`, { option: 1 })).status).toBe(409);
    expect((await t.robin.call("PUT", `${t.T}/questions/${t.q}/vote`, { option: 1, person: pat })).status).toBe(409);
    v = await t.view(t.robin);
    expect(v.questions[0].answered).toBe(0);
    expect(v.stays[0].keysFor![pat]).toBeUndefined();
    for (const b of [t.robin, t.lee]) for (const p of NO_PET) await t.answer(b, t.house, p);
    v = await t.view(t.robin);
    expect(everyoneHappy(v.stays[0], v.people)).toBe(true);
  });
  it("isn't in what a place or a new cost comes to, unless somebody adds them", async () => {
    const t = await asking(), { robin, pat, lee } = t.ids;
    await t.answer(t.lee, t.house, "cost");
    await t.robin.ok("PATCH", `${t.T}/stays/${t.house}`, { booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17" });
    await t.answer(t.lee, t.house, "cost");
    await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { app: "child" });
    await t.robin.ok("POST", `${t.T}/planned`, { title: "Boat", cents: 10000, currency: "USD", split: [robin, lee] });
    await t.robin.ok("POST", `${t.T}/planned`, { title: "Ice cream", cents: 3000, currency: "USD", split: [robin, pat, lee] });
    const v = await t.view(t.robin), lines = plannedLines(v);
    expect(v.planned.map((p) => p.split)).toEqual([[], [robin, pat, lee]]);
    expect(Object.fromEntries(lines.map((l) => [l.title, l.people]))).toEqual({ Boat: [robin, lee], "Ice cream": [robin, pat, lee], "Blue house": [robin, lee] });
    // It costs Lee more now, so the old yes doesn't count.
    expect((await t.view(t.lee)).stays[0].answers).toMatchObject([{ part: "cost", stale: true }]);
  });
});

it("keeps what a planner answered as theirs after that planner is taken off", async () => {
  const s = setup(), nora = s.browser();
  const { id } = await nora.ok("POST", "/trips", { title: "The lake", startsOn: "2027-07-10", endsOn: "2027-07-17", name: "Nora", others: ["Uma", "Walt"] });
  const T = `/trips/${id}`, v = await nora.ok("GET", T) as TripView, [, uma, walt] = v.people;
  await nora.ok("PATCH", `${T}/people/${uma.id}`, { planner: true });
  const u = s.browser();
  await u.ok("POST", "/enter", { token: uma.token });
  await u.ok("PATCH", `${T}/people/${walt.id}`, { wants: WANTS });
  await nora.ok("DELETE", `${T}/people/${uma.id}`);
  expect(person(await nora.ok("GET", T), walt.id).wantsBy).toBe(uma.id);
});
