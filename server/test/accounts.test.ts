import { describe, expect, it, vi } from "vitest";
import { MOST_IN_ALL } from "../src/accounts.ts";
import { type Browser, setup, trip } from "./helpers.ts";

const R = "robin@example.com", P = "pat@example.com";
const TRIP = { title: "The lake", startsOn: "2027-08-01", endsOn: "2027-08-03", name: "Robin", others: ["Pat"] };
type App = Pick<Awaited<ReturnType<typeof trip>>, "codeFor">;
const signIn = async (s: App, b: Browser, email: string, on?: string) => {
  await b.ok("POST", "/sign-in", { email, trip: on });
  return b.ok("POST", "/sign-in/code", { email, code: s.codeFor(email) });
};
const titles = async (b: Browser) => (await b.ok("GET", "/trips")).trips.map((t: { title: string }) => t.title);

describe("starting a trip", () => {
  it("takes an email, from someone who starts trips or is on one", async () => {
    const s = setup([R]);
    const robin = s.browser();
    expect((await robin.call("POST", "/trips", TRIP)).status).toBe(403);
    await signIn(s, robin, " Robin@Example.com ".trim().toLowerCase());
    const { id } = await robin.ok("POST", "/trips", TRIP);
    const { people } = await robin.ok("GET", `/trips/${id}`);

    const pat = s.browser();
    await pat.ok("POST", "/enter", { token: people[1].token });
    expect((await pat.call("POST", "/trips", { ...TRIP, title: "The hills", name: "Pat" })).status).toBe(403);
    await signIn(s, pat, P);
    await pat.ok("POST", "/trips", { ...TRIP, title: "The hills", name: "Pat", others: [] });
    expect((await titles(pat)).sort()).toEqual(["The hills", "The lake"]);
  });
  it("sends a stranger nothing, and tells them the same as anyone", async () => {
    const s = setup([R]);
    const b = s.browser();
    expect(await b.ok("POST", "/sign-in", { email: "stranger@example.com" })).toEqual(await b.ok("POST", "/sign-in", { email: R }));
    expect(s.mail.map((m) => m.to)).toEqual([R]);
    const no = [await b.call("POST", "/sign-in/code", { email: "stranger@example.com", code: "123456" }), await b.call("POST", "/sign-in/code", { email: R, code: "abc" })];
    expect(no[0]).toEqual(no[1]);
    for (const email of ["stranger@example.com", R]) { for (let i = 0; i < 4; i++) await b.ok("POST", "/sign-in", { email }); expect((await b.call("POST", "/sign-in", { email })).status).toBe(429); }
    s.clock.now = new Date(s.clock.now.getTime() + 61 * 60_000);
    await b.ok("POST", "/sign-in", { email: R });
  });
  it("sends only so many emails in an hour", async () => {
    const t = await trip();
    for (let i = 0; i < MOST_IN_ALL; i++) await t.pat.ok("POST", "/sign-in", { email: `a${i}@example.com` });
    expect((await t.pat.call("POST", "/sign-in", { email: P })).status).toBe(429);
  });
  it("says so when an email couldn't be sent", async () => {
    const s = setup([R], async () => { throw new Error("no"); });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await s.browser().call("POST", "/sign-in", { email: R })).json.error).toBe("Couldn't send the email. Try again in a minute.");
    quiet.mockRestore();
  });
});

describe("the code and the link", () => {
  it("stop after five wrong codes, after 15 minutes, and once they're used", async () => {
    const s = setup([R]);
    const b = s.browser();
    const ask = async () => { await b.ok("POST", "/sign-in", { email: R }); return s.codeFor(R); };
    const code = (c: string) => b.call("POST", "/sign-in/code", { email: R, code: c });
    let c = await ask();
    for (let i = 0; i < 5; i++) expect((await code(c === "000000" ? "111111" : "000000")).status).toBe(403);
    expect((await code(c)).status).toBe(429);
    c = await ask();
    s.clock.now = new Date(s.clock.now.getTime() + 16 * 60_000);
    expect((await code(c)).status).toBe(403);
    c = await ask();
    const token = s.mail.at(-1)!.link.split("/in/")[1];
    expect((await code(` ${c.slice(0, 3)} ${c.slice(3)}`)).status).toBe(200);
    expect((await code(c)).status).toBe(403);
    expect((await s.browser().call("POST", "/sign-in/link", { token })).status).toBe(404);
  });
  it("opens every trip on another phone, and signing out closes them", async () => {
    const t = await trip();
    await signIn(t, t.pat, P, t.id);
    const phone = t.browser();
    expect((await phone.call("GET", t.T)).status).toBe(401);
    await phone.ok("POST", "/sign-in", { email: P });
    await phone.ok("POST", "/sign-in/link", { token: t.mail.at(-1)!.link.split("/in/")[1] });
    expect(await phone.ok("GET", "/trips")).toMatchObject({ email: P, trips: [{ title: "The coast", name: "Pat" }] });
    expect(await t.view(phone)).toMatchObject({ me: t.ids.pat, signedIn: true });
    await phone.ok("POST", "/sign-out", {});
    expect((await phone.call("GET", t.T)).status).toBe(401);
    expect((await t.view(t.pat)).me).toBe(t.ids.pat);
  });
});

describe("whose trip it is", () => {
  it("shows an email to its person and the planners only", async () => {
    const t = await trip();
    expect((await signIn(t, t.pat, P, t.id)).id).toBe(t.id);
    const email = async (b: Browser) => (await t.view(b)).people.find((p) => p.id === t.ids.pat)!.email;
    expect([await email(t.pat), await email(t.robin), await email(t.lee)]).toEqual([P, P, null]);
    expect(JSON.stringify(await t.view(t.lee))).not.toContain(P);
  });
  it("won't let someone else with the link move a trip to their own email", async () => {
    const t = await trip();
    await signIn(t, t.pat, P, t.id);
    const other = t.browser();
    await other.ok("POST", "/enter", { token: t.people[1].token });
    expect((await t.view(other)).signedIn).toBe(false);
    expect((await other.call("POST", "/sign-in", { email: "other@example.com", trip: t.id })).status).toBe(403);
    // Signing in from the first page doesn't take it either.
    await signIn(t, other, "other@example.com");
    expect((await t.view(t.pat)).people.find((p) => p.id === t.ids.pat)!.email).toBe(P);
  });
  it("won't put two people on a trip under one email", async () => {
    const t = await trip();
    await signIn(t, t.pat, P, t.id);
    await t.lee.ok("POST", "/sign-in", { email: P, trip: t.id });
    const r = await t.lee.call("POST", "/sign-in/code", { email: P, code: t.codeFor(P) });
    expect([r.status, r.json.error]).toEqual([409, "On this trip, that's already Pat's email. Use another one."]);
  });
  it("moves someone's trips to a new address, but not onto somebody else's", async () => {
    const t = await trip();
    await signIn(t, t.pat, P, t.id);
    await signIn(t, t.pat, "pat2@example.com", t.id);
    expect((await t.pat.ok("GET", "/trips")).email).toBe("pat2@example.com");
    const phone = t.browser();
    await phone.ok("POST", "/sign-in", { email: P });
    expect(t.mail.filter((m) => m.to === P)).toHaveLength(1);
    await signIn(t, t.robin, R, t.id);
    await t.pat.ok("POST", "/sign-in", { email: R, trip: t.id });
    expect((await t.pat.call("POST", "/sign-in/code", { email: R, code: t.codeFor(R) })).status).toBe(409);
  });
  it("keeps every trip this browser opened from a link, before signing in or after", async () => {
    const t = await trip();
    await signIn(t, t.pat, P, t.id);
    const { id } = await t.robin.ok("POST", "/trips", TRIP);
    const { people } = await t.robin.ok("GET", `/trips/${id}`);
    await t.lee.ok("POST", "/enter", { token: people[1].token });
    await signIn(t, t.lee, "lee@example.com", t.id);
    expect((await titles(t.lee)).sort()).toEqual(["The coast", "The lake"]);
    await t.robin.ok("POST", `/trips/${id}/people/${people[1].id}/link`, {});
    const fresh = (await t.robin.ok("GET", `/trips/${id}`)).people[1].token;
    await t.pat.ok("POST", "/enter", { token: fresh });
    const phone = t.browser();
    await signIn(t, phone, P);
    expect((await titles(phone)).sort()).toEqual(["The coast", "The lake"]);
  });
  it("takes the email off with a new link, and signs out a planner's other phones", async () => {
    const t = await trip();
    await signIn(t, t.pat, P, t.id);
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/link`, {});
    expect((await t.pat.call("GET", t.T)).status).toBe(401);
    const { token } = (await t.view(t.robin)).people.find((p) => p.id === t.ids.pat)!;
    await t.pat.ok("POST", "/enter", { token });
    expect((await t.view(t.pat)).people.find((p) => p.id === t.ids.pat)!.email).toBe(P);
    const laptop = t.browser();
    await signIn(t, t.robin, R, t.id);
    await signIn(t, laptop, R);
    await t.robin.ok("POST", `${t.T}/people/${t.ids.robin}/link`, {});
    expect((await laptop.call("GET", t.T)).status).toBe(401);
    expect((await t.view(t.robin)).me).toBe(t.ids.robin);
  });
});

describe("a planner who opens somebody else's link", () => {
  it("stays themselves, and it doesn't count as that person opening the trip", async () => {
    const t = await trip();
    const { people } = await t.robin.ok("POST", `${t.T}/people`, { name: "Kit" });
    const kit = people.find((p: { name: string }) => p.name === "Kit");
    expect(await t.robin.ok("POST", "/enter", { token: kit.token })).toEqual({ id: t.id, still: { link: "Kit", you: "Robin" } });
    const v = await t.view(t.robin);
    expect([v.me, v.people.find((p) => p.id === kit.id)!.joined]).toEqual([t.ids.robin, false]);
    // Their own link says nothing about it.
    expect(await t.robin.ok("POST", "/enter", { token: t.people[0].token })).toEqual({ id: t.id });
    expect((await t.robin.call("POST", `${t.T}/switch`, { personId: t.ids.lee })).status).toBe(403);
    // It's the same on a phone that only signed in with their email, and with another planner's link.
    await signIn(t, t.robin, R, t.id);
    const phone = t.browser();
    await signIn(t, phone, R);
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { planner: true });
    expect((await phone.ok("POST", "/enter", { token: t.people[2].token })).still).toEqual({ link: "Lee", you: "Robin" });
    expect((await t.view(phone)).me).toBe(t.ids.robin);
  });
  it("goes straight to the trip from the group's link", async () => {
    const t = await trip();
    const still = { id: t.id, still: { link: "", you: "Robin" } };
    expect((await t.robin.ok("POST", "/group", { token: t.token })).opened).toEqual(still);
    // A page from before doesn't know that, and asks who they are.
    expect(await t.robin.ok("POST", "/join", { token: t.token, personId: t.ids.pat })).toEqual(still);
    expect((await t.view(t.robin)).me).toBe(t.ids.robin);
    expect((await t.browser().ok("POST", "/group", { token: t.token })).opened).toBeUndefined();
  });
  it("changes nothing for anyone else, or on a trip they don't plan", async () => {
    const t = await trip();
    expect(await t.pat.ok("POST", "/enter", { token: t.people[2].token })).toEqual({ id: t.id });
    expect((await t.view(t.pat)).me).toBe(t.ids.lee);
    const { id } = await t.lee.ok("POST", "/trips", TRIP);
    const { people } = await t.lee.ok("GET", `/trips/${id}`);
    expect(await t.robin.ok("POST", "/enter", { token: people[1].token })).toEqual({ id });
    // Nor once somebody else plans it.
    await t.robin.ok("PATCH", `${t.T}/people/${t.ids.lee}`, { planner: true });
    await t.lee.ok("PATCH", `${t.T}/people/${t.ids.robin}`, { planner: false });
    expect(await t.robin.ok("POST", "/enter", { token: t.people[1].token })).toEqual({ id: t.id });
    expect((await t.view(t.robin)).me).toBe(t.ids.pat);
  });
});
