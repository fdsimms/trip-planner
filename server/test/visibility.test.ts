import { describe, expect, it } from "vitest";
import { device, fakePush, HOST, PNG, setup, trip } from "./helpers.ts";
import { teller } from "../src/notify.ts";

const NATURE = { around: "nature", neighbors: "far", stairs: "few", shower: "own", more: "no hot tub, please", spend: { max: 12300, currency: "CAD" } };

describe("getting in", () => {
  it("shows nothing to a browser that hasn't opened a link, and doesn't say the trip exists", async () => {
    const t = await trip();
    const stranger = t.browser();
    const real = await stranger.call("GET", t.T);
    const made = await stranger.call("GET", "/trips/nope");
    expect(real).toEqual(made);
    expect(real.status).toBe(401);
    for (const [m, p] of [["POST", "/items"], ["POST", "/stays"], ["POST", "/costs"], ["POST", "/packing"], ["PATCH", ""], ["GET", "/calendar.ics"]]) expect((await stranger.call(m, t.T + p, m === "GET" ? undefined : {})).status).toBe(401);
  });
  it("lets the group's link in as anyone but a planner", async () => {
    const t = await trip();
    const b = t.browser();
    const g = await b.ok("POST", "/group", { token: t.token });
    expect(g.people.map((p: any) => p.name)).toEqual(["Pat", "Lee"]);
    expect(JSON.stringify(g)).not.toContain("Robin");
    expect((await b.call("POST", "/join", { token: t.token, personId: t.ids.robin })).status).toBe(403);
    await b.ok("POST", "/join", { token: t.token, personId: t.ids.lee });
    expect((await t.view(b)).me).toBe(t.ids.lee);
  });
  it("lets two people share a computer, but not into a planner's place", async () => {
    const t = await trip();
    expect((await t.pat.ok("POST", `${t.T}/switch`, { personId: t.ids.lee })).me).toBe(t.ids.lee);
    expect((await t.pat.call("POST", `${t.T}/switch`, { personId: t.ids.robin })).status).toBe(403);
  });
  it("signs everyone out of an old link when there's a new one", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/link`, {});
    expect((await t.pat.call("GET", t.T)).status).toBe(401);
    expect((await t.browser().call("POST", "/enter", { token: t.people[1].token })).status).toBe(404);
  });
  it("refuses a change sent from another site", async () => {
    const t = await trip();
    for (const Origin of ["https://evil.example", "null"]) expect((await t.robin.raw("PATCH", t.T, { title: "Hi", startsOn: "2027-07-10", endsOn: "2027-07-11" }, { Origin })).status).toBe(403);
  });
});

describe("what each person is sent", () => {
  it("lists who's on each trip as a name and a color, and nothing else about them", async () => {
    const t = await trip();
    const [card] = (await t.pat.ok("GET", "/trips")).trips;
    expect(card.people.map((p: any) => p.name)).toEqual(["Robin", "Pat", "Lee"]);
    for (const p of card.people) expect(Object.keys(p).sort()).toEqual(["color", "id", "name"]);
    expect((await t.browser().ok("GET", "/trips")).trips).toEqual([]);
  });
  it("doesn't send what's said about a place to someone who hasn't answered all of it", async () => {
    const t = await trip();
    const h = await t.house();
    for (const p of ["around", "room", "stairs", "nearby", "cost"] as const) await t.answer(t.pat, h, p);
    await t.pat.ok("POST", `${t.T}/comments`, { stayId: h, text: "the porch is crooked" });
    for (const b of [t.lee, t.robin]) expect(JSON.stringify(await t.view(b))).not.toContain("crooked");
  });
  it("keeps links for planners", async () => {
    const t = await trip();
    const pat = JSON.stringify(await t.view(t.pat));
    for (const secret of [t.token, ...t.people.map((p) => p.token!)]) expect(pat).not.toContain(secret);
  });
  it("tells only planners what someone wants and how they answered", async () => {
    const t = await trip();
    const h = await t.house();
    await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { wants: NATURE });
    await t.answer(t.pat, h, "around", "no", "too close to the road");
    const lee = JSON.stringify(await t.view(t.lee));
    expect(lee).not.toContain("hot tub");
    expect(lee).not.toContain("too close to the road");
    expect((await t.stay(t.lee, h)).answers).toEqual([]);
    const robin = await t.view(t.robin);
    expect(robin.people[1].wants).toEqual(NATURE);
    expect(robin.stays[0].answers[0]).toMatchObject({ personId: t.ids.pat, note: "too close to the road", stale: false });
    expect((await t.view(t.pat)).stays[0].answers).toHaveLength(1);
  });
  it("tells only planners how somebody answered about a hotel, and what others are being shown", async () => {
    const t = await trip(), h = await t.house({ kind: "hotel", totalCents: 54000, currency: "EUR" });
    await t.pat.ok("PUT", `${t.T}/stays/${h}/answers`, { whole: true, answer: "no", bothers: ["cost"], note: "more than I can spend", key: (await t.stay(t.pat, h)).whole });
    const lee = await t.stay(t.lee, h);
    expect(lee).toMatchObject({ whole: expect.any(String), answers: [] });
    expect(lee.wholeFor).toBeUndefined();
    expect(JSON.stringify(await t.view(t.lee))).not.toContain("more than I can spend");
    const robin = await t.stay(t.robin, h);
    // There's nothing for a planner to answer for whoever has answered.
    expect(Object.keys(robin.wholeFor!)).toEqual([t.ids.lee]);
    expect(robin.answers.find((a) => a.answer === "no")).toMatchObject({ personId: t.ids.pat, part: "cost", note: "more than I can spend" });
  });
  it("gives one person's ticket to them, whoever added it and the planners, and nobody else a word of it", async () => {
    const t = await trip();
    const item = (await t.robin.ok("POST", `${t.T}/items`, { title: "Boat to the island", day: "2027-07-11" })).items[0].id;
    const add = (b: Parameters<typeof t.view>[0], b2: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ item, ...b2 })) f.append(k, v); f.append("file", new File([PNG], "a-file.png")); return b.ok("POST", `${t.T}/tickets`, f); };
    await add(t.robin, { person: t.ids.pat, title: "Seat for Pat" });
    await add(t.robin, { title: "Booking for all" });
    const [seat] = (await t.view(t.robin)).tickets!;
    expect((await t.view(t.pat)).tickets).toHaveLength(2);
    const lee = JSON.stringify([await t.view(t.lee), await t.lee.ok("GET", `${t.T}/changes`)]);
    expect(lee).toContain("Booking for all");
    for (const secret of ["Seat for Pat", seat.id]) expect(lee).not.toContain(secret);
    const file = async (b: Parameters<typeof t.view>[0]) => (await b.raw("GET", `${t.T}/tickets/${seat.id}`)).status;
    expect([await file(t.robin), await file(t.pat), await file(t.lee)]).toEqual([200, 200, 404]);
  });
  it("lets everyone see who has nothing left to do, and not why", async () => {
    const t = await trip();
    const ready = async () => (await t.view(t.lee)).people.map((p) => p.ready);
    expect(await ready()).toEqual([false, false, false]);
    await t.pat.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { wants: NATURE });
    expect(await ready()).toEqual([false, true, false]);
    const h = await t.house();
    expect(await ready()).toEqual([false, false, false]);
    for (const p of ["around", "room", "stairs", "nearby", "cost"] as const) await t.answer(t.pat, h, p, "no");
    expect(await ready()).toEqual([false, true, false]);
  });
  it("tells only them and the planners what somebody can spend, and nobody else that a place is more", async () => {
    const t = await trip(), { pat, lee } = t.ids;
    await t.pat.ok("PATCH", `${t.T}/people/${pat}`, { wants: NATURE });
    await t.lee.ok("PATCH", `${t.T}/people/${lee}`, { wants: { ...NATURE, more: "", spend: "private" } });
    const without = JSON.stringify((await t.view(t.lee)).people.map((p) => [p.id, p.wants]));
    await t.house({ totalCents: 900000, currency: "CAD", checkIn: "2027-07-10", checkOut: "2027-07-17" });
    const seen = async (b: typeof t.pat) => (await t.view(b)).people.map((p) => p.wants?.spend);
    expect([await seen(t.robin), await seen(t.pat), await seen(t.lee)]).toEqual([[undefined, NATURE.spend, "private"], [undefined, NATURE.spend, undefined], [undefined, undefined, "private"]]);
    // $428 a night each is a lot more than Pat said. Lee's page is the same as if it weren't.
    const lees = await t.view(t.lee);
    expect(JSON.stringify(lees.people.map((p) => [p.id, p.wants]))).toBe(without);
    expect(JSON.stringify(lees)).not.toMatch(/12300|123\b/);
  });
  it("hides a house, and its pictures, until it's shown", async () => {
    const t = await trip();
    const h = await t.house({ shown: false });
    const v = await t.robin.ok("POST", `${t.T}/stays/${h}/photos?kind=road`, PNG);
    const photo = `${t.T}/photos/${v.stays[0].photos[0].id}`;
    expect((await t.view(t.pat)).stays).toEqual([]);
    expect((await t.pat.raw("GET", photo)).status).toBe(404);
    expect((await t.pat.call("PUT", `${t.T}/stays/${h}/answers`, { part: "around", answer: "works", key: "" })).status).toBe(404);
    await t.robin.ok("PATCH", `${t.T}/stays/${h}`, { shown: true });
    expect((await t.pat.raw("GET", photo)).headers.get("Content-Type")).toBe("image/png");
  });
  it("keeps your own packing yours, from planners too", async () => {
    const t = await trip();
    const v = await t.pat.ok("POST", `${t.T}/packing`, { title: "Anniversary present", mine: true });
    expect(JSON.stringify(await t.view(t.robin))).not.toContain("Anniversary");
    expect((await t.robin.call("PATCH", `${t.T}/packing/${v.packing[0].id}`, { packed: true })).status).toBe(404);
    expect((await t.robin.call("DELETE", `${t.T}/packing/${v.packing[0].id}`)).status).toBe(404);
  });
  it("keeps whether you've packed your own of what everyone brings to you, from planners too", async () => {
    const t = await trip();
    const id = (await t.robin.ok("POST", `${t.T}/packing`, { title: "Warm hat", everyone: true })).packing[0].id;
    await t.pat.ok("PATCH", `${t.T}/packing/${id}`, { packed: true });
    const packed = async (b: typeof t.pat) => (await t.view(b)).packing[0].packed;
    expect([await packed(t.pat), await packed(t.robin), await packed(t.lee)]).toEqual([true, false, false]);
    await t.pat.ok("PATCH", `${t.T}/packing/${id}`, { packed: false });
    expect(await packed(t.pat)).toBe(false);
    expect((await t.lee.call("PATCH", `${t.T}/packing/${id}`, { bring: true })).status).toBe(409);
  });
  it("takes off whoever was bringing something, and every checkmark, when it moves to the other kind", async () => {
    const t = await trip();
    const id = (await t.robin.ok("POST", `${t.T}/packing`, { title: "Rope" })).packing[0].id;
    await t.pat.ok("PATCH", `${t.T}/packing/${id}`, { bring: true });
    await t.pat.ok("PATCH", `${t.T}/packing/${id}`, { packed: true });
    expect((await t.lee.ok("PATCH", `${t.T}/packing/${id}`, { everyone: true })).packing[0]).toMatchObject({ everyone: true, broughtBy: null, packed: false });
    await t.pat.ok("PATCH", `${t.T}/packing/${id}`, { packed: true });
    await t.lee.ok("PATCH", `${t.T}/packing/${id}`, { everyone: false });
    await t.lee.ok("PATCH", `${t.T}/packing/${id}`, { everyone: true });
    expect((await t.view(t.pat)).packing[0].packed).toBe(false);
  });
  it("shows everyone the jobs, and only planners why somebody can't do theirs", async () => {
    const t = await trip();
    const [{ id }] = (await t.robin.ok("POST", `${t.T}/jobs`, { title: "Ask about parking", who: t.ids.pat })).jobs;
    expect((await t.view(t.lee)).jobs).toMatchObject([{ title: "Ask about parking", who: t.ids.pat }]);
    for (const b of [t.pat, t.lee]) expect("cant" in (await t.view(b)).jobs![0]).toBe(false);
    expect("seen" in (await t.view(t.lee)).jobs![0]).toBe(false);
    await t.pat.ok("PATCH", `${t.T}/jobs/${id}`, { who: null, cant: "Back surgery" });
    expect(JSON.stringify(await t.view(t.robin))).toContain("Back surgery");
    for (const b of [t.pat, t.lee]) expect(JSON.stringify([await t.view(b), await b.ok("GET", `${t.T}/changes`)])).not.toContain("Back surgery");
  });
  it("lets anyone check off shopping, but only whoever is bringing something pack it", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/packing`, { title: "Bread", buy: true });
    const [bread, tent] = (await t.robin.ok("POST", `${t.T}/packing`, { title: "Tent" })).packing;
    expect((await t.pat.ok("PATCH", `${t.T}/packing/${bread.id}`, { packed: true })).packing[0].packed).toBe(true);
    await t.pat.ok("PATCH", `${t.T}/packing/${tent.id}`, { bring: true });
    expect((await t.lee.call("PATCH", `${t.T}/packing/${tent.id}`, { packed: true })).status).toBe(403);
    expect((await t.lee.call("PATCH", `${t.T}/packing/${tent.id}`, { bring: true })).status).toBe(409);
  });
  it("shows how others answered a question only once you have", async () => {
    const t = await trip();
    const q = (await t.robin.ok("POST", `${t.T}/questions`, { title: "One base or two?", options: ["One", "Two"] })).questions[0].id;
    await t.pat.ok("PUT", `${t.T}/questions/${q}/vote`, { option: 1 });
    expect((await t.view(t.lee)).questions[0]).toMatchObject({ votes: null, answered: 1, mine: null });
    expect((await t.view(t.robin)).questions[0].votes).toBeNull();
    expect((await t.lee.ok("PUT", `${t.T}/questions/${q}/vote`, { option: 0 })).questions[0].votes).toHaveLength(2);
    await t.robin.ok("PUT", `${t.T}/questions/${q}/settled`, { option: 1 });
    expect((await t.pat.call("PUT", `${t.T}/questions/${q}/vote`, { option: 0 })).status).toBe(409);
  });
  it("never reaches into another trip", async () => {
    const t = await trip();
    const h = await t.house();
    const item = (await t.pat.ok("POST", `${t.T}/items`, { title: "Whales" })).items[0].id;
    const other = t.browser();
    const { id } = await other.ok("POST", "/trips", { title: "Other", startsOn: "2027-07-10", endsOn: "2027-07-11", name: "Sky" });
    for (const [m, p, b] of [["PATCH", `/stays/${h}`, { title: "Mine" }], ["DELETE", `/stays/${h}`], ["PATCH", `/items/${item}`, { title: "Mine" }], ["DELETE", `/items/${item}`], ["PATCH", `/people/${t.ids.pat}`, { name: "Mine" }], ["PUT", `/items/${item}/coming`, { coming: true }]] as const)
      expect((await other.call(m, `/trips/${id}${p}`, b)).status, `${m} ${p}`).toBe(404);
  });
});

describe("who may change what", () => {
  it("keeps the houses, the days, people and questions with planners", async () => {
    const t = await trip();
    const h = await t.house();
    const planned = (await t.robin.ok("POST", `${t.T}/items`, { title: "Ferry", day: "2027-07-11", at: "09:00" })).items[0].id;
    for (const [m, p, b] of [["PATCH", "", { title: "X", startsOn: "2027-07-10", endsOn: "2027-07-11" }], ["POST", "/stays", { title: "X" }], ["PATCH", `/stays/${h}`, { title: "X" }], ["DELETE", `/stays/${h}`], ["POST", "/people", { name: "X" }], ["DELETE", `/people/${t.ids.lee}`], ["PATCH", `/people/${t.ids.lee}`, { name: "X" }], ["PATCH", `/people/${t.ids.pat}`, { planner: true }], ["POST", `/people/${t.ids.robin}/link`, {}], ["POST", "/questions", { title: "X", options: ["a", "b"] }], ["PATCH", `/items/${planned}`, { title: "X" }], ["DELETE", `/items/${planned}`], ["POST", "/items", { title: "X", day: "2027-07-11" }]] as const)
      expect((await t.pat.call(m, t.T + p, b)).status, `${m} ${p}`).toBe(403);
  });
  it("lets anyone add an idea and change only their own", async () => {
    const t = await trip();
    const v = await t.pat.ok("POST", `${t.T}/items`, { title: "Whales" });
    expect(v.items[0]).toMatchObject({ day: null, in: [t.ids.pat] });
    const p = `${t.T}/items/${v.items[0].id}`;
    expect((await t.lee.call("PATCH", p, { title: "No" })).status).toBe(403);
    await t.lee.ok("PUT", `${p}/coming`, { coming: false });
    await t.pat.ok("PATCH", p, { title: "Whale watching" });
    const planned = (await t.robin.ok("PATCH", p, { day: "2027-07-12", at: "10:00" })).items[0];
    expect(planned).toMatchObject({ title: "Whale watching", day: "2027-07-12", in: [t.ids.pat], out: [t.ids.lee] });
  });
  it("puts what was planned on a dropped day back with the ideas", async () => {
    const t = await trip();
    await t.robin.ok("POST", `${t.T}/items`, { title: "Ferry", day: "2027-07-17", at: "09:00" });
    const v = await t.robin.ok("PATCH", t.T, { title: "The coast", startsOn: "2027-07-10", endsOn: "2027-07-16" });
    expect(v.items[0]).toMatchObject({ title: "Ferry", day: null, at: "09:00" });
  });
  it("sends what was forwarded in to its sender and the planners only, and never anyone's address for it", async () => {
    const t = await trip();
    t.db.prepare("INSERT INTO sent (id, trip_id, person_id, email_id, at, subject, body, drafts) VALUES ('s1', ?, ?, 'e1', '2027-03-01T12:00:00Z', 'Flight', 'AB12CD', '[]')").run(t.id, t.ids.pat);
    t.db.prepare("UPDATE people SET inbox = 'pat-abc' WHERE id = ?").run(t.ids.pat);
    for (const b of [t.robin, t.pat]) expect((await t.view(b)).sent).toHaveLength(1);
    expect((await t.view(t.lee)).sent).toEqual([]);
    for (const b of [t.robin, t.pat, t.lee]) expect(JSON.stringify(await t.view(b))).not.toContain("pat-abc");
  });
  it("always has a planner", async () => {
    const t = await trip();
    expect((await t.robin.call("PATCH", `${t.T}/people/${t.ids.robin}`, { planner: false })).status).toBe(400);
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.pat}`, { planner: true });
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.robin}`, { planner: false });
    expect((await t.pat.call("POST", `${t.T}/people`, { name: "Sam" })).status).toBe(200);
  });
});

describe("travel and cars", () => {
  it("shows everyone on the trip how others are getting there, and who's in which car", async () => {
    const t = await trip();
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: "fly", note: "AC 123" });
    await t.pat.ok("POST", `${t.T}/cars`, { title: "The van", driver: t.ids.pat, seats: 5 });
    const v = await t.view(t.lee);
    expect([v.travel[0].note, v.cars[0].title]).toEqual(["AC 123", "The van"]);
  });
});

describe("day notes and stops", () => {
  it("are seen by everyone on the trip, and changed only by planners", async () => {
    const s = await trip();
    await s.robin.ok("PUT", `${s.T}/days/2027-07-10`, { note: "Bring cash" });
    await s.robin.ok("POST", `${s.T}/stops`, { name: "Town", firstDay: "2027-07-10", lastDay: "2027-07-11" });
    expect((await s.view(s.pat)).dayNotes).toEqual({ "2027-07-10": "Bring cash" });
    expect((await s.view(s.pat)).stops).toHaveLength(1);
    const id = (await s.view(s.pat)).stops![0]!.id;
    expect((await s.pat.call("DELETE", `${s.T}/stops/${id}`)).status).toBe(403);
    expect((await s.pat.call("PUT", `${s.T}/days/2027-07-10`, { note: "" })).status).toBe(403);
  });
});

it("shows what a planner answered for somebody to whoever would see that person's own answer, and nobody else", async () => {
  const t = await trip(), { robin, pat } = t.ids;
  const id = await t.house({ totalCents: 90000, currency: "USD" });
  const { questions: [q] } = await t.robin.ok("POST", `${t.T}/questions`, { title: "Dinners?", options: ["Together", "In turns"] });
  await t.robin.ok("PATCH", `${t.T}/people/${pat}`, { wants: NATURE });
  await t.robin.ok("PUT", `${t.T}/questions/${q.id}/vote`, { option: 1, person: pat });
  const key = (await t.view(t.robin)).stays[0].keysFor![pat].cost;
  await t.robin.ok("PUT", `${t.T}/stays/${id}/answers`, { part: "cost", answer: "no", note: "more than Pat wants to pay", key, person: pat });
  // Lee isn't a planner and hasn't voted: only that somebody answered the question.
  const lee = await t.view(t.lee);
  expect(JSON.stringify(lee)).not.toMatch(/hot tub|12300|more than Pat|keysFor|"said"/);
  expect(lee.people.map((p) => [p.wants, p.wantsBy])).toEqual([[null, null], [null, null], [null, null]]);
  expect(lee.stays[0].answers).toEqual([]);
  expect(lee.questions[0]).toMatchObject({ answered: 1, votes: null, forYou: null });
  // Pat is told what was said for them, and who said it, but not how anyone else voted.
  await t.lee.ok("PUT", `${t.T}/questions/${q.id}/vote`, { option: 0 });
  const pats = await t.view(t.pat);
  expect(pats.people[1]).toMatchObject({ wants: NATURE, wantsBy: robin });
  expect(pats.stays[0].answers).toMatchObject([{ personId: pat, part: "cost", by: robin }]);
  expect(pats.questions[0]).toMatchObject({ forYou: { by: robin, option: 1 }, mine: null, votes: null });
  expect(pats.questions[0].said).toBeUndefined();
  // Answering for Pat doesn't show the planner how Lee voted before voting themselves.
  expect((await t.view(t.robin)).questions[0]).toMatchObject({ votes: null, said: [{ personId: pat, option: 1 }, { personId: t.ids.lee, option: null }] });
});

describe("someone who isn't coming anymore", () => {
  const taken = async () => {
    const t = await trip(), { robin, pat, lee } = t.ids;
    await t.house({ address: "12 Harbor Lane" });
    await t.robin.ok("PATCH", t.T, { notes: "The key is under the mat" });
    await t.robin.ok("POST", `${t.T}/items`, { kind: "do", title: "Boat ride", day: "2027-07-11" });
    for (const [b, pay] of [[t.robin, { venmo: "@robin" }], [t.lee, { venmo: "@lee" }]] as const) await b.ok("PUT", `${t.T}/pay`, pay);
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Deposit", cents: 60000, currency: "CAD", paidBy: robin, split: [robin, pat, lee] });
    await t.lee.ok("POST", `${t.T}/costs`, { title: "Surprise cake", cents: 4000, currency: "CAD", paidBy: lee, split: [robin, lee] });
    await t.robin.ok("POST", `${t.T}/people/${pat}/off`, {});
    return t;
  };
  it("sees what they owe and who to ask, and nothing else about the trip", async () => {
    const t = await taken(), v = await t.view(t.pat), all = JSON.stringify(v);
    expect(v.notComing).toEqual({ lines: [{ kind: "part", title: "Deposit", who: null, cents: 20000, currency: "CAD" }], owes: [{ from: t.ids.pat, to: t.ids.robin, cents: 20000, currency: "CAD" }] });
    expect([v.title, v.me, v.people.map((p) => p.name), v.people[1].pay]).toEqual(["The coast", t.ids.pat, ["Pat", "Robin"], { venmo: "robin" }]);
    for (const hidden of ["Blue house", "Harbor Lane", "under the mat", "Boat ride", "cake", "Lee", "lee", t.people[0].token!, t.people[1].token!, t.token]) expect(all).not.toContain(hidden);
    // Everything else a page reads is there and empty, for one that was open when they were taken off.
    const before = await t.view(t.lee);
    for (const [k, was] of Object.entries(before)) if (Array.isArray(was) && !["people", "off", "timeChanges", "currencies"].includes(k)) expect((v as any)[k] ?? [], k).toEqual([]);
  });
  it("is refused everything but seeing it, paying it back and how they can be paid", async () => {
    const t = await taken();
    const routes = [...new Set(t.app.routes.filter((r) => r.path.startsWith("/api/trips/:trip") && r.method !== "ALL").map((r) => `${r.method} ${r.path.replace(/^\/api/, "")}`))];
    expect(routes.length).toBeGreaterThan(50);
    const open: string[] = [];
    for (const r of routes) {
      const [method, path] = r.split(" ");
      const res = await t.pat.raw(method, path.replace(":trip", t.id).replace(/:\w+(\{[^}]+\})?/g, "x"), method === "GET" || method === "DELETE" ? undefined : { title: "Mine", cents: 100, currency: "CAD", paidBy: t.ids.pat, split: [t.ids.pat] });
      if (res.status !== 403) open.push(r);
    }
    expect(open.sort()).toEqual(["GET /trips/:trip", "PUT /trips/:trip/pay"]);
    const pay = (from: string, to: string) => t.pat.call("POST", `${t.T}/costs`, { title: "Paid back", cents: 20000, currency: "CAD", paidBy: from, split: [to], payback: true });
    expect((await pay(t.ids.lee, t.ids.robin)).status).toBe(403);
    expect((await pay(t.ids.pat, t.ids.robin)).json.notComing.owes).toEqual([]);
    expect((await t.view(t.robin)).costs[0]).toMatchObject({ payback: true, paidBy: t.ids.pat });
  });
  it("isn't on the group link, and keeps their own, with the trip marked in their list", async () => {
    const t = await taken();
    expect((await t.browser().ok("POST", "/group", { token: t.token })).people.map((p: any) => p.name)).toEqual(["Lee"]);
    expect((await t.browser().call("POST", "/join", { token: t.token, personId: t.ids.pat })).status).not.toBe(200);
    const phone = t.browser();
    await phone.ok("POST", "/enter", { token: t.people[1].token });
    expect((await t.view(phone)).notComing!.owes).toHaveLength(1);
    // Neither list has them among who's coming, and theirs doesn't say who is.
    const [theirs, lees] = [(await phone.ok("GET", "/trips")).trips[0], (await t.lee.ok("GET", "/trips")).trips[0]];
    expect([theirs.id, theirs.off, theirs.people]).toEqual([t.id, true, undefined]);
    expect([lees.off, lees.people.map((p: any) => p.name)]).toEqual([undefined, ["Robin", "Lee"]]);
  });
});

describe("a link marked as sent", () => {
  it("is for planners to set and see, and goes when the link is replaced", async () => {
    const t = await trip();
    const path = `${t.T}/people/${t.ids.lee}/link-sent`;
    expect((await t.pat.call("PUT", path, { sent: true })).status).toBe(403);
    await t.robin.ok("PUT", path, { sent: true });
    const lee = async (b: typeof t.robin) => (await t.view(b)).people.find((p) => p.id === t.ids.lee)!;
    expect((await lee(t.robin)).linkSent).toBe(t.clock.now.toISOString());
    expect(await lee(t.pat)).not.toHaveProperty("linkSent");
    await t.robin.ok("PUT", path, { sent: false });
    expect((await lee(t.robin)).linkSent).toBeNull();
    await t.robin.ok("PUT", path, { sent: true });
    await t.robin.ok("POST", `${t.T}/people/${t.ids.lee}/link`, {});
    expect((await lee(t.robin)).linkSent).toBeNull();
  });
});

describe("what changed", () => {
  it("never has a place that only planners can see, and has it as new once it's shown", async () => {
    const t = await trip(), later = () => { t.clock.now = new Date(t.clock.now.getTime() + 60_000); };
    const changed = async (b: typeof t.robin) => [await t.view(b).then((v) => v.changes), await b.ok("GET", `${t.T}/changes`)];
    later();
    const id = await t.house({ title: "Secret cabin", shown: false, booked: true, checkIn: "2027-07-10", checkOut: "2027-07-14" });
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { rooms: [{ name: "The hidden loft", bed: "Queen", steps: 0, shower: "shared", people: [t.ids.pat] }] });
    later();
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { checkOut: "2027-07-15" });
    expect(JSON.stringify(await changed(t.pat))).not.toMatch(/Secret|hidden/);
    expect(JSON.stringify(await changed(t.robin))).toContain("Secret cabin");
    later();
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { shown: true });
    expect((await t.view(t.pat)).changes).toMatchObject([{ what: "stay", id, before: null, after: { booked: true, checkOut: "2027-07-15" } }]);
    // Taken back, or deleted without ever being shown, it's gone from there again.
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { shown: false });
    expect(JSON.stringify(await changed(t.pat))).not.toContain("Secret");
    const other = await t.house({ title: "Secret barn", shown: false, booked: true });
    later();
    await t.robin.ok("DELETE", `${t.T}/stays/${other}`);
    expect(JSON.stringify(await changed(t.pat))).not.toContain("Secret barn");
  });

  it("has people's answers and when the group was told for planners alone, and nothing for someone who's off", async () => {
    const t = await trip(), id = await t.house();
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.robin.ok("POST", `${t.T}/items`, { kind: "do", title: "Boat ride", day: "2027-07-11" });
    await t.answer(t.pat, id, "cost", "no", "Too much for me");
    await t.robin.ok("PUT", `${t.T}/changes/told`, { upTo: t.clock.now.toISOString() });
    expect(await t.robin.ok("GET", `${t.T}/changes`)).toMatchObject({ news: [{ note: "Too much for me" }], told: { by: t.ids.robin } });
    expect(await t.lee.ok("GET", `${t.T}/changes`)).toMatchObject({ news: [], told: null });
    expect((await t.browser().call("GET", `${t.T}/changes`)).status).toBe(401);
  });
});

it("shows the trip's photo to the people on it and nobody else", async () => {
  const t = await trip();
  const v = await t.robin.ok("POST", `${t.T}/photo?at=20`, PNG);
  expect(v.photo.at).toBe(20);
  const url = `${t.T}/photos/${v.photo.id}`;
  expect((await t.pat.raw("GET", url)).headers.get("Content-Type")).toBe("image/png");
  expect((await t.browser().raw("GET", url)).status).not.toBe(200);
  // Before joining, the group link shows the drawing only.
  expect(JSON.stringify((await t.browser().call("POST", "/enter", { token: t.token })).json)).not.toContain(v.photo.id);

  expect((await t.pat.call("POST", `${t.T}/photo`, PNG)).status).toBe(403);
  expect((await t.pat.call("PATCH", t.T, { photoAt: 80 })).status).toBe(403);
  expect((await t.pat.call("DELETE", `${t.T}/photo`)).status).toBe(403);

  expect((await t.robin.ok("PATCH", t.T, { photoAt: 80 })).photo).toEqual({ id: v.photo.id, at: 80 });
  expect((await t.robin.call("PATCH", t.T, { photoAt: 101 })).status).toBe(400);
  // A new one has a new address, because a phone keeps a picture for good.
  const next = await t.robin.ok("POST", `${t.T}/photo`, PNG);
  expect(next.photo).toEqual({ id: expect.not.stringMatching(v.photo.id), at: 50 });
  expect((await t.pat.raw("GET", url)).status).toBe(404);
  expect((await t.robin.ok("DELETE", `${t.T}/photo`)).photo).toBeNull();

  await t.robin.ok("POST", `${t.T}/photo`, PNG);
  await t.robin.ok("DELETE", `${t.T}/people/${t.ids.pat}`);
  expect((await t.pat.call("GET", t.T)).json.photo).toBeUndefined();
});

it("sends someone's own souvenirs to them alone, planners included", async () => {
  const t = await trip();
  await t.pat.ok("POST", `${t.T}/souvenirs`, { id: "abcDEF123_-9", who: "Robin", what: "A scarf" });
  await t.pat.ok("POST", `${t.T}/souvenirs`, { what: "Magnet", shared: true });
  for (const b of [t.robin, t.lee]) {
    expect((await t.view(b)).souvenirs.map((s) => s.what)).toEqual(["Magnet"]);
    for (const [method, body] of [["PATCH", { got: true }], ["DELETE", undefined]] as const) expect((await b.call(method, `${t.T}/souvenirs/abcDEF123_-9`, body)).status).toBe(404);
  }
  expect((await t.view(t.pat)).souvenirs.map((s) => s.what)).toEqual(["A scarf", "Magnet"]);
});

describe("taxis and rideshares", () => {
  const spot = { lat: 44.55, lng: -64.05 };
  const rides = async () => {
    const t = await trip({ maps: { find: async () => ({ ...spot, zone: "America/Halifax", name: "Gull Cove" }), zone: async () => "America/Halifax", drive: async () => null } });
    await t.pat.ok("POST", `${t.T}/items`, { kind: "taxi", airline: "Uber", to: "the harbor", day: "2027-07-11", at: "09:00" });
    await t.pat.ok("POST", `${t.T}/taxis`, { name: "Cove Taxi", phone: "902-555-0142" });
    return t;
  };
  it("are for everyone on the trip to see, and nobody who's off it", async () => {
    const t = await rides();
    for (const b of [t.robin, t.lee]) {
      const v = await t.view(b);
      expect(v.items.find((i) => i.title === "Uber to the harbor")!.in).toEqual([t.ids.pat]);
      expect(v.taxis!.map((x) => x.name)).toEqual(["Cove Taxi"]);
    }
    await t.robin.ok("POST", `${t.T}/people/${t.ids.lee}/off`, {});
    const off = await t.view(t.lee);
    expect(off.taxis).toBeUndefined();
    expect(JSON.stringify(off)).not.toMatch(/Uber|Cove Taxi/);
    expect((await t.lee.call("POST", `${t.T}/taxis`, { name: "Another" })).status).toBe(403);
  });
  it("don't say which country a place is in, or where, before it's shown to everyone", async () => {
    const t = await rides(), ride = (v: Awaited<ReturnType<typeof t.view>>) => v.items.find((i) => i.title === "Taxi to Secret cottage")!;
    const id = await t.house({ title: "Secret cottage", ...spot, spot: "exact", checkIn: "2027-07-10", checkOut: "2027-07-17", booked: true, shown: false });
    await t.robin.ok("POST", `${t.T}/items`, { kind: "taxi", airline: "Taxi", to: "Secret cottage", day: "2027-07-10" });
    await t.view(t.robin);
    await new Promise((r) => setTimeout(r, 20));
    const [robin, pat] = [await t.view(t.robin), await t.view(t.pat)];
    expect(robin.zones).toEqual({ [id as unknown as string]: "America/Halifax" });
    expect(ride(robin).drop).toMatchObject(spot);
    expect(pat.zones).toEqual({});
    expect(ride(pat).drop).toBeUndefined();
  });
});

describe("notifications", () => {
  it("say only what their person can see, and whether they're on is told to that phone alone", async () => {
    const phone = fakePush(), t = await trip({ push: phone.push }), tell = teller(t.db, { push: phone.push, send: async () => {}, url: HOST, now: () => t.clock.now });
    const later = async () => { for (let n = 0; n < 4; n++) { t.clock.now = new Date(t.clock.now.getTime() + 60_000); await tell(); } return phone.got(); };
    // The middle of the day on their phones, wherever this runs: nothing is sent at night.
    t.clock.now = new Date("2027-03-01T15:00:00Z");
    for (const [b, name] of [[t.pat, "pat"], [t.lee, "lee"]] as const) await b.ok("PUT", `${t.T}/push`, device(name, "Etc/UTC"));
    // A place only planners see, somebody else's job, what someone wants and an answer aren't for either of them.
    const id = await t.house({ title: "Secret cottage", shown: false });
    await t.robin.ok("POST", `${t.T}/jobs`, { title: "Buy Lee a present", who: t.ids.robin });
    await t.lee.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { wants: NATURE });
    expect(await later()).toEqual([]);
    await t.robin.ok("PATCH", `${t.T}/stays/${id}`, { shown: true });
    expect((await later()).map((p) => p.to).sort()).toEqual(["https://push.example.com/lee", "https://push.example.com/pat"]);
    await t.answer(t.pat, id, "room", "no", "I snore");
    expect(await later()).toEqual([]);
    const [pat, robin] = [await t.view(t.pat), await t.view(t.robin)];
    expect([pat.push!.on, robin.push!.on]).toEqual([true, false]);
    expect(JSON.stringify(robin)).not.toContain("push.example.com");
    // A second browser of the same person's has its own.
    const other = t.browser();
    await other.ok("POST", "/enter", { token: t.people[1].token });
    expect((await t.view(other)).push!.on).toBe(false);
  });
});
