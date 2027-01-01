import { describe, expect, it } from "vitest";
import { type Browser, trip } from "./helpers.ts";
import { fellThrough, isLate, jobDue, jobsLeft, jobsOn, jobWhen, mayChangeJob, nobodyDoes } from "../../shared/jobs.ts";
import { reminder } from "../../shared/remind.ts";
import { tripTasks } from "../../shared/tasks.ts";
import { whatElse } from "../../shared/off.ts";
import type { Job, TripView } from "../../shared/types.ts";

const job = (more: Partial<Job> = {}): Job => ({ id: "j1", title: "Ask about parking", day: null, at: null, note: "", who: "kit", done: false, addedBy: "noor", given: null, leftBy: null, ...more });
const dated = { startsOn: "2027-06-11", endsOn: "2027-06-14" };

describe("when a job is for", () => {
  it("is by a day before the trip, and on one of the trip's", () => {
    const of = (day: string | null, at: string | null = null, today?: string) => jobWhen(dated, { day, at }, today);
    expect([of(null), of("2027-06-01"), of("2027-06-12"), of("2027-06-12", "08:00"), of("2027-06-20"), of("2027-06-12", "08:00", "2027-06-12")])
      .toEqual(["", "By Tuesday, June 1", "Saturday, June 12", "Saturday, June 12 at 8:00 AM", "By Sunday, June 20", "Today at 8:00 AM"]);
    // With no dates yet, there's no day of the trip.
    expect(jobWhen({ startsOn: null, endsOn: null }, { day: "2027-06-12", at: null })).toBe("By Saturday, June 12");
  });
  it("says so once it has passed, until it's done", () => {
    expect([isLate(job({ day: "2027-06-01" }), "2027-06-01"), isLate(job({ day: "2027-06-01" }), "2027-06-02"), isLate(job({ day: "2027-06-01", done: true }), "2027-06-02")]).toEqual([false, true, false]);
    expect(jobDue(dated, job({ day: "2027-06-01" }), "2027-06-02")).toBe("Was due June 1");
  });
});
describe("what somebody still has to do", () => {
  const jobs = [job({ id: "none" }), job({ id: "late", day: "2027-06-12", at: "18:00" }), job({ id: "early", day: "2027-06-12", at: "08:00" }), job({ id: "done", day: "2027-06-12", done: true }), job({ id: "hers", who: "noor" }), job({ id: "keys", day: "2027-06-16" })];
  const ids = (list: Job[]) => list.map((j) => j.id);
  it("is theirs that aren't done, soonest first, and after the trip only what was for then", () => {
    expect(ids(jobsLeft({ ...dated, jobs }, "kit", "2027-06-01"))).toEqual(["early", "late", "keys", "none"]);
    expect(ids(jobsLeft({ ...dated, jobs }, "kit", "2027-06-15"))).toEqual(["keys"]);
    expect(jobsLeft({ ...dated }, "kit", "2027-06-01")).toEqual([]);
  });
  it("is on the plan only on one of the trip's days, done or not", () => {
    expect(ids(jobsOn({ ...dated, jobs }, "kit", "2027-06-12"))).toEqual(["early", "late", "done"]);
    expect(jobsOn({ ...dated, jobs }, "kit", "2027-06-16")).toEqual([]);
  });
  it("is nobody's when somebody was going to and isn't", () => {
    expect([nobodyDoes(job({ who: null })), nobodyDoes(job({ who: null, done: true })), fellThrough(job({ who: null })), fellThrough(job({ who: null, leftBy: "kit" })), fellThrough(job({ who: null, cant: { personId: "kit", note: "" } }))]).toEqual([true, false, false, true, true]);
  });
  it("is for a planner, or whoever added it, to change", () => {
    expect([mayChangeJob(job(), "kit", false), mayChangeJob(job(), "noor", false), mayChangeJob(job(), "lou", true)]).toEqual([false, true, true]);
  });
});

async function going() {
  const t = await trip();
  const jobs = async (b: Browser = t.robin) => (await t.view(b)).jobs!;
  const add = async (b: Browser, body: object = {}) => { const have = new Set((await jobs()).map((j) => j.id)); const v = await b.ok("POST", `${t.T}/jobs`, { title: "Ask about parking", ...body }) as TripView; return v.jobs!.find((j) => !have.has(j.id))!.id; };
  const change = (b: Browser, id: string, body: object) => b.call("PATCH", `${t.T}/jobs/${id}`, body);
  const did = (b: Browser, id: string, done = true) => b.call("PUT", `${t.T}/jobs/${id}/done`, { done });
  const one = async (id: string, b: Browser = t.robin) => (await jobs(b)).find((j) => j.id === id)!;
  return { ...t, jobs, add, change, did, one };
}

describe("giving somebody a job", () => {
  it("is a planner's to do, and theirs right away", async () => {
    const t = await going(), { robin, pat, lee } = t.ids;
    const id = await t.add(t.robin, { who: pat, day: "2027-06-01", note: "The host's number is in the listing" });
    expect(await t.one(id)).toMatchObject({ who: pat, given: { by: robin }, addedBy: robin, seen: false, done: false, cant: null });
    expect((await t.pat.call("POST", `${t.T}/jobs`, { title: "Get ice", who: lee })).status).toBe(403);
    // Refused as a whole, so it isn't left on the list without anybody.
    expect((await t.jobs()).length).toBe(1);
    expect((await t.change(t.pat, id, { who: lee })).status).toBe(403);
  });
  it("lets anyone add one, and take one that nobody is doing", async () => {
    const t = await going(), { pat, lee } = t.ids;
    const id = await t.add(t.lee, { title: "Get firewood" });
    expect((await t.change(t.pat, id, { who: pat })).status).toBe(200);
    expect(await t.one(id)).toMatchObject({ who: pat, given: null, seen: true, addedBy: lee });
    const { status, json } = await t.change(t.lee, id, { who: lee });
    expect([status, json.error]).toEqual([409, "Pat is already doing that."]);
    // Said again by a phone with a bad signal, it's still theirs.
    expect((await t.change(t.pat, id, { who: pat })).status).toBe(200);
  });
  it("lets them say they can't, with a reason for the planners alone", async () => {
    const t = await going(), { pat, lee, robin } = t.ids;
    const id = await t.add(t.robin, { who: pat });
    expect((await t.change(t.lee, id, { who: null })).status).toBe(409);
    expect((await t.change(t.pat, id, { who: null, cant: "I'm away that week" })).status).toBe(200);
    expect(await t.one(id)).toMatchObject({ who: null, given: null, cant: { personId: pat, note: "I'm away that week" } });
    for (const b of [t.pat, t.lee]) expect(JSON.stringify(await t.view(b))).not.toContain("away that week");
    await t.change(t.lee, id, { who: lee });
    expect((await t.one(id)).cant).toBe(null);
    // A planner who takes their own name off has nobody to tell.
    await t.change(t.robin, id, { who: robin });
    await t.change(t.robin, id, { who: null });
    expect((await t.one(id)).cant).toBe(null);
  });
  it("shows who has it to everyone, and whether they've seen it to them and the planners", async () => {
    const t = await going(), id = await t.add(t.robin, { who: t.ids.pat }), seen = async () => [(await t.one(id)).seen, (await t.one(id, t.pat)).seen, "seen" in (await t.one(id, t.lee))];
    expect((await t.one(id, t.lee)).who).toBe(t.ids.pat);
    expect(await seen()).toEqual([false, false, false]);
    await t.lee.ok("PUT", `${t.T}/jobs/seen`, { ids: [id] });
    await t.robin.ok("PUT", `${t.T}/jobs/seen`, { ids: [id] });
    expect(await seen()).toEqual([false, false, false]);
    await t.pat.ok("PUT", `${t.T}/jobs/seen`, { ids: [id, "nothing"] });
    expect(await seen()).toEqual([true, true, false]);
    // Given to somebody else, it's new again.
    await t.change(t.robin, id, { who: t.ids.lee });
    expect(await seen()).toEqual([false, undefined, true]);
  });
  it("is checked off by whoever has it, or a planner, and only once somebody has", async () => {
    const t = await going(), id = await t.add(t.robin, { who: t.ids.pat });
    expect((await t.did(t.lee, id)).status).toBe(403);
    for (let n = 0; n < 2; n++) expect((await t.did(t.pat, id)).status).toBe(200);
    expect((await t.one(id)).done).toBe(true);
    expect((await t.change(t.robin, id, { who: t.ids.lee })).status).toBe(409);
    expect((await t.did(t.robin, id, false)).status).toBe(200);
    const open = await t.add(t.robin);
    expect((await t.did(t.pat, open)).json.error).toContain("Say you'll do it first");
  });
  it("is changed and taken off by a planner or whoever added it, and not by whoever is doing it", async () => {
    const t = await going(), id = await t.add(t.lee, { day: "2027-07-12", at: "08:00" });
    await t.change(t.pat, id, { who: t.ids.pat });
    expect((await t.change(t.pat, id, { title: "Something else" })).status).toBe(403);
    expect((await t.pat.call("DELETE", `${t.T}/jobs/${id}`)).status).toBe(403);
    expect((await t.change(t.lee, id, { note: "Ask twice" })).status).toBe(200);
    expect(await t.one(id)).toMatchObject({ title: "Ask about parking", day: "2027-07-12", at: "08:00", note: "Ask twice", who: t.ids.pat });
    // A time means nothing without its day.
    expect((await t.change(t.robin, id, { day: null })).status).toBe(200);
    expect((await t.one(id)).at).toBe(null);
    expect((await t.change(t.robin, id, { at: "09:00" })).status).toBe(400);
    expect((await t.lee.call("DELETE", `${t.T}/jobs/${id}`)).status).toBe(200);
    expect((await t.did(t.robin, id)).status).toBe(404);
  });
  it("isn't for somebody who isn't on the trip, or without saying what", async () => {
    const t = await going(), other = await going(), id = await other.add(other.robin);
    expect((await t.robin.call("POST", `${t.T}/jobs`, { title: "Get ice", who: other.ids.pat })).status).toBe(404);
    expect((await t.robin.call("POST", `${t.T}/jobs`, { title: " " })).status).toBe(400);
    for (const r of [await t.change(t.robin, id, { title: "Mine now" }), await t.did(t.robin, id), await t.robin.call("DELETE", `${t.T}/jobs/${id}`)]) expect(r.status).toBe(404);
  });
});

describe("somebody who isn't coming anymore", () => {
  it("leaves what they hadn't done to nobody, said first, and has it back when they are after all", async () => {
    const t = await going(), { pat, lee } = t.ids;
    const [open, over] = [await t.add(t.robin, { who: pat, title: "Get the keys" }), await t.add(t.robin, { who: pat, title: "Ask about parking" })];
    await t.did(t.pat, over);
    const v = await t.view(t.robin);
    expect(whatElse(v, v.people.find((p) => p.id === pat)!, "2027-03-01")).toContainEqual({ kind: "job", title: "Nobody is doing this: Get the keys", lines: ["Pat was"] });
    await t.robin.ok("POST", `${t.T}/people/${pat}/off`, {});
    expect(await t.one(open)).toMatchObject({ who: null, leftBy: pat });
    expect(await t.one(over)).toMatchObject({ who: pat, done: true });
    await t.robin.ok("POST", `${t.T}/people/${pat}/back`, {});
    expect(await t.one(open)).toMatchObject({ who: pat, leftBy: null });
    // Whoever took over keeps it.
    await t.robin.ok("POST", `${t.T}/people/${pat}/off`, {});
    await t.change(t.lee, open, { who: lee });
    await t.robin.ok("POST", `${t.T}/people/${pat}/back`, {});
    expect(await t.one(open)).toMatchObject({ who: lee, leftBy: null });
  });
  it("is kept when a job was all they were down for", async () => {
    const t = await going();
    const kim = (await t.robin.ok("POST", `${t.T}/people`, { name: "Kim" })).people.find((p: { name: string }) => p.name === "Kim").id;
    await t.add(t.robin, { who: kim });
    expect((await t.robin.ok("POST", `${t.T}/people/${kim}/off`, {})).off.map((p: { name: string }) => p.name)).toEqual(["Kim"]);
  });
});

describe("being reminded of a job", () => {
  const link = "https://trips.example.com/#/p/x";
  it("is in the text with whatever else they still have to answer, and by itself", async () => {
    const t = await going(), text = async (today = "2027-03-01") => { const v = await t.view(t.robin); return reminder(v, v.people.find((p) => p.id === t.ids.pat)!, today, link); };
    await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { wants: { around: "town", neighbors: "fine", stairs: "few", shower: "own", more: "", spend: "any" } });
    await t.add(t.robin, { who: t.ids.pat, day: "2027-06-01" });
    expect(await text()).toBe(`Hi Pat! A quick reminder about our trip.\n\nYour job by Tuesday, June 1: Ask about parking.\n\nThis is your link: ${link}`);
    expect(await text("2027-06-05")).toContain("Your job: Ask about parking. It was due June 1.");
    await t.house();
    await t.add(t.robin, { who: t.ids.pat, title: "Get the keys", day: "2027-07-10", at: "15:00" });
    expect((await text()).split("\n\n")[1]).toBe("Your jobs:\nAsk about parking (by Tuesday, June 1)\nGet the keys (on Saturday, July 10 at 3:00 PM)");
    expect(await text()).toMatch(/^Hi Pat! When you get a chance, could you open our trip and /);
  });
  it("is one of their to-dos in an app that lists them", async () => {
    const t = await going(), id = await t.add(t.robin, { who: t.ids.pat, day: "2027-06-01", note: "Ask for two cars" });
    expect(tripTasks(await t.view(t.pat), "2027-03-01")).toContainEqual({ key: `job:${id}`, title: "Ask about parking", due: "2027-06-01", note: "Ask for two cars", path: `packing/jobs/${id}`, canCheck: true });
    expect(tripTasks(await t.view(t.robin), "2027-03-01").some((x) => x.key.startsWith("job:"))).toBe(false);
  });
});
