import { describe, expect, it } from "vitest";
import { trip } from "./helpers.ts";

/** Robin plans and has an email. Pat answers. */
async function planned() {
  const t = await trip();
  t.db.prepare("INSERT INTO accounts (id, email, created_at) VALUES ('a', 'robin@example.com', '')").run();
  t.db.prepare("UPDATE people SET account_id = 'a' WHERE id = ?").run(t.ids.robin);
  const house = await t.house();
  const later = () => { t.clock.now = new Date(t.clock.now.getTime() + 60_000); };
  return { ...t, house, later, news: async () => (await t.view(t.robin)).news!, seen: async () => t.robin.ok("PUT", `${t.T}/news/seen`, { thing: house, upTo: (await t.view(t.robin)).news![0].at }) };
}

describe("what's new for a planner", () => {
  it("lists what doesn't work, and not what does", async () => {
    const t = await planned();
    await t.answer(t.pat, t.house, "around");
    await t.answer(t.pat, t.house, "cost", "unsure", "A lot");
    expect(await t.news()).toMatchObject([{ kind: "stay", personId: t.ids.pat, part: "cost", answer: "unsure", note: "A lot" }]);
  });

  it("clears once they've looked, and saying the same again isn't news", async () => {
    const t = await planned();
    await t.answer(t.pat, t.house, "cost", "no");
    await t.seen();
    expect(await t.news()).toEqual([]);
    t.later();
    await t.answer(t.pat, t.house, "cost", "no");
    expect(await t.news()).toEqual([]);
    await t.answer(t.pat, t.house, "cost", "no", "Too much");
    expect(await t.news()).toHaveLength(1);
  });

  it("is sent to planners alone", async () => {
    const t = await planned();
    await t.answer(t.pat, t.house, "cost", "no");
    const lee = await t.view(t.lee);
    expect(lee.news).toBeUndefined();
    expect(lee.alerts).toBeUndefined();
  });

  it("has who answered about the dates", async () => {
    const t = await planned();
    await t.robin.ok("POST", `${t.T}/dates`, { choices: [{ from: "2027-08-01", to: "2027-08-08" }, { from: "2027-09-01", to: "2027-09-08" }] });
    const [a, b] = (await t.view(t.pat)).dates.choices;
    await t.pat.ok("PUT", `${t.T}/dates/answers`, { answers: { [a.id]: "works", [b.id]: "no" } });
    expect(await t.news()).toMatchObject([{ kind: "dates", personId: t.ids.pat, works: 1, total: 2 }]);
    expect(t.mail).toEqual([]);
  });
});

describe("the email to a planner", () => {
  it("is one for each person and place until they've looked", async () => {
    const t = await planned();
    await t.answer(t.pat, t.house, "around");
    expect(t.mail).toEqual([]);
    await t.answer(t.pat, t.house, "cost", "no", "Too much");
    await t.answer(t.pat, t.house, "stairs", "unsure");
    expect(t.mail.map((m) => [m.to, m.subject])).toEqual([["robin@example.com", "Pat: the cost doesn't work (The coast)"]]);
    expect(t.mail[0].text).toContain("“Too much”");
    expect(t.mail[0].text).toContain(`/#/t/${t.id}/email`);
    await t.answer(t.lee, t.house, "cost", "no");
    expect(t.mail).toHaveLength(2);
    t.later();
    await t.seen();
    t.later();
    await t.answer(t.pat, t.house, "nearby", "no");
    expect(t.mail).toHaveLength(3);
  });

  it("doesn't run what someone typed as HTML", async () => {
    const t = await planned();
    await t.answer(t.pat, t.house, "cost", "no", '<img src=x onerror="a">');
    expect(t.mail[0].html).not.toContain("<img src=x");
  });

  it("stops when they say so, and only they can", async () => {
    const t = await planned();
    expect((await t.pat.call("PATCH", `${t.T}/people/${t.ids.robin}`, { alerts: false })).status).toBe(403);
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.robin}`, { alerts: false });
    expect((await t.view(t.robin)).alerts).toBe(false);
    await t.answer(t.pat, t.house, "cost", "no");
    expect(t.mail).toEqual([]);
  });

  it("isn't sent to a planner about their own answer", async () => {
    const t = await planned();
    await t.answer(t.robin, t.house, "cost", "no");
    expect(t.mail).toEqual([]);
  });
});
