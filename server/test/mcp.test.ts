import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isPublicAddress } from "../src/fetchPicture.ts";
import { MAX_WAITING } from "../src/oauth.ts";
import { type Browser, HOST, PNG, setup, trip } from "./helpers.ts";

const VERIFIER = "a-verifier-that-is-long-enough-to-be-one-0123456789";
const CALLBACK = "https://claude.example/callback";
type App = ReturnType<typeof setup>;
const post = async (s: App, path: string, body: string, type: string, headers: Record<string, string> = {}) => {
  const res = await s.app.request(`${HOST}${path}`, { method: "POST", headers: { Host: "trips.example.com", "Content-Type": type, Accept: "application/json, text/event-stream", ...headers }, body });
  return { status: res.status, json: (await res.json()) as any, res };
};
const token = (s: App, form: Record<string, string>) => post(s, "/oauth/token", new URLSearchParams(form).toString(), "application/x-www-form-urlencoded");
const register = (s: App, more: object = {}) => post(s, "/oauth/register", JSON.stringify({ client_name: "Claude", redirect_uris: [CALLBACK], ...more }), "application/json");
const rpc = (s: App, access: string, method: string, params: object = {}) => post(s, "/mcp", JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), "application/json", { Authorization: `Bearer ${access}` });

async function connect(s: App, who: Browser) {
  const clientId = (await register(s)).json.client_id as string;
  const query = { response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"), code_challenge_method: "S256", state: "st8" };
  const allow = async () => new URL((await who.ok("POST", "/connect/answer", { query, allow: true })).redirect).searchParams.get("code")!;
  const trade = async (code: string, verifier = VERIFIER) => token(s, { grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: CALLBACK });
  const tokens = (await trade(await allow())).json as { access_token: string; refresh_token: string };
  /** A tool's answer: parsed when there's JSON in it, and `error` when it refused. */
  const tool = async (name: string, args: object = {}) => {
    const { json } = await rpc(s, tokens.access_token, "tools/call", { name, arguments: args });
    const text = json.result.content[0].text as string;
    let data: any = null;
    try { data = JSON.parse(text.slice(text.indexOf("{"))); } catch { /* Only words. */ }
    return { text, data, error: !!json.result.isError };
  };
  return { clientId, query, tokens, allow, trade, tool };
}

describe("connecting Claude", () => {
  it("says where to sign in when there's no token", async () => {
    const s = setup();
    const r = await post(s, "/mcp", "{}", "application/json");
    expect(r.status).toBe(401);
    expect(r.res.headers.get("WWW-Authenticate")).toContain(`${HOST}/.well-known/oauth-protected-resource/mcp`);
    const about = async (path: string) => (await s.app.request(`${HOST}${path}`, { headers: { Host: "trips.example.com" } })).json();
    expect(await about("/.well-known/oauth-protected-resource/mcp")).toMatchObject({ resource: `${HOST}/mcp`, authorization_servers: [HOST] });
    expect(await about("/.well-known/oauth-authorization-server")).toMatchObject({ issuer: HOST, registration_endpoint: `${HOST}/oauth/register`, code_challenge_methods_supported: ["S256"] });
  });

  it("sends the person to the Connect page, and never to an address the app didn't register", async () => {
    const s = await trip();
    const { query } = await connect(s, s.robin);
    const ask = (q: object) => s.app.request(`${HOST}/oauth/authorize?${new URLSearchParams({ ...query, ...q })}`);
    expect((await ask({})).headers.get("Location")).toMatch(/^\/#\/connect\?/);
    const bad = await ask({ redirect_uri: "https://evil.example/cb" });
    expect([bad.status, bad.headers.get("Location")]).toEqual([400, null]);
    expect(new URL((await ask({ code_challenge_method: "plain" })).headers.get("Location")!).searchParams.get("error")).toBe("invalid_request");
    expect((await s.robin.call("POST", "/connect/answer", { query: { ...query, redirect_uri: "https://evil.example/cb" }, allow: true })).status).toBe(400);
  });

  it("says who's asking, and lets nobody in who hasn't opened their link, or who says no", async () => {
    const s = await trip();
    const { query } = await connect(s, s.robin);
    expect(await s.pat.ok("POST", "/connect", { query })).toMatchObject({ name: "Claude", host: "claude.example", trips: [{ title: "The coast", name: "Pat" }] });
    const stranger = s.browser();
    expect((await stranger.ok("POST", "/connect", { query })).trips).toEqual([]);
    expect((await stranger.call("POST", "/connect/answer", { query, allow: true })).status).toBe(401);
    const no = new URL((await s.pat.ok("POST", "/connect/answer", { query, allow: false })).redirect).searchParams;
    expect([no.get("error"), no.get("code"), no.get("state")]).toEqual(["access_denied", null, "st8"]);
    // From another site, with the browser's cookie.
    expect((await s.pat.raw("POST", "/connect/answer", { query, allow: true }, { Origin: "https://evil.example" })).status).toBe(403);
  });

  it("needs the right verifier, and each code and refresh token works once", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const code = await c.allow();
    expect((await c.trade(code, "x".repeat(50))).json.error).toBe("invalid_grant");
    expect((await c.trade(code)).json.error).toBe("invalid_grant");
    const again = () => token(s, { grant_type: "refresh_token", refresh_token: c.tokens.refresh_token, client_id: c.clientId });
    expect((await again()).status).toBe(200);
    expect((await again()).json.error).toBe("invalid_grant");
    s.clock.now = new Date(s.clock.now.getTime() + 61 * 60_000);
    expect((await rpc(s, c.tokens.access_token, "tools/list")).status).toBe(401);
  });

  it("is listed for the person who let it in and nobody else, once, and stops when they disconnect it", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    await c.tool("get_trips");
    const list = (b: Browser) => b.ok("GET", `${s.T}/connections`);
    const [mine] = await list(s.robin);
    expect(mine).toMatchObject({ name: "Claude", lastUsedAt: s.clock.now.toISOString() });
    expect(await list(s.pat)).toEqual([]);
    await s.pat.ok("DELETE", `${s.T}/connections/${mine.id}`);
    expect((await rpc(s, c.tokens.access_token, "tools/list")).status).toBe(200);
    // Connecting the same app again replaces it.
    const { access_token } = (await c.trade(await c.allow())).json;
    expect((await rpc(s, c.tokens.access_token, "tools/list")).status).toBe(401);
    const [now, ...more] = await list(s.robin);
    expect(more).toEqual([]);
    expect(await s.robin.ok("DELETE", `${s.T}/connections/${now.id}`)).toEqual([]);
    expect((await rpc(s, access_token, "tools/list")).status).toBe(401);
    expect((s.db.prepare("SELECT COUNT(*) AS n FROM devices WHERE key_hash LIKE 'app:%'").get() as { n: number }).n).toBe(0);
  });

  it("is cut off by a new link and by being taken off the trip, like any other device", async () => {
    const s = await trip();
    const [mine, pats] = [await connect(s, s.robin), await connect(s, s.pat)];
    const works = async (c: typeof mine) => (await rpc(s, c.tokens.access_token, "tools/list")).status;
    // One allowed and not traded yet goes too.
    const waiting = await mine.allow();
    await s.robin.ok("POST", `${s.T}/people/${s.ids.robin}/link`, {});
    expect([await works(mine), await works(pats)]).toEqual([401, 200]);
    const late = (await mine.trade(waiting)).json.access_token;
    expect((await rpc(s, late, "tools/list")).status).toBe(401);
    // Off the trip, it's still connected for their other trips, and this one isn't there.
    await s.robin.ok("DELETE", `${s.T}/people/${s.ids.pat}`);
    expect((await pats.tool("get_trips")).data.trips).toEqual([]);
    for (const [tool, args] of [["get_trip", {}], ["get_lists_and_costs", {}], ["remove_car", { car_id: "x" }]] as const) expect((await pats.tool(tool, { trip_id: s.id, ...args })).text).toContain("not coming on this trip anymore");
  });

  it("keeps to a number of apps nobody has let in", async () => {
    const s = setup();
    for (let i = 0; i < MAX_WAITING; i++) expect((await register(s)).status).toBe(201);
    expect((await register(s)).status).toBe(429);
    s.clock.now = new Date(s.clock.now.getTime() + 25 * 3600_000);
    expect((await register(s)).status).toBe(201);
    expect((await register(s, { client_name: "x".repeat(30_000) })).status).toBe(413);
  });
});

describe("what Claude sees", () => {
  it("never includes anyone's link, whoever connected it", async () => {
    const s = await trip();
    const id = await s.house({ checkIn: "2027-07-10", checkOut: "2027-07-13" });
    const secrets = [s.token, ...s.people.map((p) => p.token!)];
    for (const b of [s.robin, s.pat]) {
      const c = await connect(s, b);
      const all = await Promise.all([c.tool("get_trips"), c.tool("get_trip", { trip_id: s.id }), c.tool("get_house", { trip_id: s.id, house_id: id }), c.tool("whats_left", { trip_id: s.id, today: "2027-03-01" }), c.tool("get_lists_and_costs", { trip_id: s.id })]);
      expect(all.map((x) => x.error)).toEqual([false, false, false, false, false]);
      for (const x of secrets) expect(all.map((r) => r.text).join()).not.toContain(x);
    }
  });

  it("is only what that person sees", async () => {
    const s = await trip();
    const id = await s.house();
    const hidden = await s.house({ title: "Secret cabin", shown: false });
    await s.pat.ok("PATCH", `${s.T}/people/${s.ids.pat}`, { wants: { around: "nature", neighbors: "far", stairs: "few", shower: "own", more: "Somewhere wild", spend: { max: 4700, currency: "CAD" } } });
    await s.answer(s.pat, id, "around", "no", "Too close to the road");
    await s.pat.ok("POST", `${s.T}/packing`, { title: "Sleeping pills", mine: true });
    const [robin, lee, pat] = [await connect(s, s.robin), await connect(s, s.lee), await connect(s, s.pat)];
    const everything = async (c: typeof lee) => (await Promise.all([c.tool("get_trip", { trip_id: s.id }), c.tool("get_house", { trip_id: s.id, house_id: id }), c.tool("whats_left", { trip_id: s.id, today: "2027-03-01" }), c.tool("get_lists_and_costs", { trip_id: s.id })])).map((r) => r.text).join();
    const [leeSees, robinSees, patSees] = [await everything(lee), await everything(robin), await everything(pat)];
    for (const x of ["Too close to the road", "Somewhere wild", "Secret cabin", "Sleeping pills", "waitingForOthers", "upToANight", "moreThanTheyCanSpend"]) expect(leeSees).not.toContain(x);
    for (const x of ["Too close to the road", "Somewhere wild", "Secret cabin", "waitingForOthers", '"upToANight": 47'.replaceAll(" ", "")]) expect(robinSees.replaceAll(" ", "")).toContain(x.replaceAll(" ", ""));
    expect(robinSees).not.toContain("Sleeping pills");
    expect(patSees).toContain("Sleeping pills");
    expect((await lee.tool("get_house", { trip_id: s.id, house_id: hidden })).error).toBe(true);
    // Another trip on the same server.
    const other = await s.browser().ok("POST", "/trips", { title: "Elsewhere", startsOn: "2027-08-01", endsOn: "2027-08-03", name: "Kim" });
    expect((await robin.tool("get_trip", { trip_id: other.id })).error).toBe(true);
    expect((await robin.tool("get_trips")).data.trips).toHaveLength(1);
  });

  it("says what's left, with a reminder to send each person", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    await s.house({ checkIn: "2027-07-10", checkOut: "2027-07-13", booked: true, cancelBy: "2027-05-01" });
    await c.tool("save_plan_item", { trip_id: s.id, items: [{ title: "Boat tour", day: "2027-07-11", still_to_book: true, book_by: "2027-02-20", booked_by: "me" }] });
    const { data } = await c.tool("whats_left", { trip_id: s.id, today: "2027-03-01" });
    expect(data.stillToBook).toMatchObject([{ title: "Boat tour", bookBy: "2027-02-20", bookingIt: "Robin", late: true }]);
    expect(data.nightsWithNothingBooked).toEqual(["2027-07-13", "2027-07-14", "2027-07-15", "2027-07-16"]);
    expect(data.nowhereToSleepWhenOthersDo).toBeUndefined();
    expect(data.cancelBy).toEqual([{ house: "Blue house", booked: true, lastDayToCancelForFree: "2027-05-01" }]);
    expect(data.daysWithNothingPlanned).toHaveLength(7);
    expect(data.waitingForOthers.map((w: { person: string }) => w.person)).toEqual(["Pat", "Lee"]);
    expect(data.waitingForOthers[0].reminder).toBe("Hi Pat! When you get a chance, could you open our trip and say what you'd like in a place to stay and look at Blue house?");
    // A flight that's late now, over something that hasn't been moved.
    expect(data.planToCheck).toBeUndefined();
    await c.tool("save_plan_item", { trip_id: s.id, items: [{ kind: "flight", title: "WS 88", day: "2027-07-10", at: "12:20", until: "16:50" }, { kind: "car", title: "Pick up the van", day: "2027-07-10", at: "14:30" }] });
    const late = async (day: string) => (await c.tool("whats_left", { trip_id: s.id, today: day })).data.planToCheck;
    expect([await late("2027-07-10"), await late("2027-07-11")]).toEqual([["Pick up the van is at the same time as WS 88."], undefined]);
    await s.robin.ok("PATCH", `${s.T}/stays/${(await s.view(s.robin)).stays[0].id}`, { who: [s.ids.robin, s.ids.pat] });
    expect((await c.tool("whats_left", { trip_id: s.id, today: "2027-07-11" })).data.nowhereToSleepWhenOthersDo).toEqual([{ people: ["Lee"], nights: ["2027-07-11", "2027-07-12"] }]);
  });
});

describe("what Claude changes", () => {
  it("fills in a place to stay, seen only by planners", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const kept = await c.tool("save_house", { trip_id: s.id, title: "The hotel", booked: true });
    expect(kept.data.next).toContain("booked, but only planners can see it");
    expect((await c.tool("whats_left", { trip_id: s.id, today: "2027-03-01" })).data.bookingsToCheck).toEqual(["The hotel is booked, but only planners can see it."]);
    await c.tool("remove_house", { trip_id: s.id, house_id: kept.data.id });
    const made = await c.tool("save_house", { trip_id: s.id, title: "Red cottage", url: "https://stays.example/1", total: 812.5, currency: "CAD", rooms: [{ name: "Loft", bed: "Queen" }] });
    const id = made.data.id;
    expect(made.data.next).toContain("send shown: true");
    expect(made.data.notKnownYet).toEqual(["What's around it", "Nearest house", "Exact address", "Your room", "Steps at the front door", "Steps up to your room", "Shower", "What's nearby", "Refund"]);
    expect(await s.stay(s.robin, id)).toMatchObject({ around: "unknown", neighbors: "unknown", spot: "rough", shown: false, booked: false, totalCents: 81250, rooms: [{ name: "Loft", bed: "Queen", shower: "unknown", steps: null }] });
    await c.tool("save_house", { trip_id: s.id, house_id: id, around: "alone", neighbors: "far", around_note: "Trees on three sides." });
    expect(await s.stay(s.robin, id)).toMatchObject({ around: "alone", neighbors: "far", aroundNote: "Trees on three sides.", shown: false });
  });

  it("says who can see a new place that was added already shown", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const made = await c.tool("save_house", { trip_id: s.id, title: "Red cottage", shown: true });
    expect(made.text).toContain("Everyone can see it.");
    expect(made.data.next).toBeUndefined();
    expect((await s.stay(s.pat, made.data.id)).shown).toBe(true);
  });

  it("marks something booked from that one field", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const made = await c.tool("save_plan_item", { trip_id: s.id, items: [{ title: "Boat tour", day: "2027-07-11", at: "10:00", note: "Bring hats", still_to_book: true, book_by: "2027-02-20" }] });
    const item_id = made.data.items[0].id;
    const r = await c.tool("save_plan_item", { trip_id: s.id, items: [{ item_id, still_to_book: false }] });
    expect(r.data.items[0]).toEqual({ id: item_id, kind: "do", icon: "sail", title: "Boat tour", day: "2027-07-11", at: "10:00", note: "Bring hats", saidTheyreIn: undefined, saidNotForThem: undefined });
  });

  it("says which icon an activity has, and picks another", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const made = await c.tool("save_plan_item", { trip_id: s.id, items: [{ title: "Lighthouse walk", day: "2027-07-11" }, { kind: "eat", title: "Lunch at the museum", day: "2027-07-11" }] });
    expect(made.data.items.map((i: { icon?: string }) => i.icon)).toEqual(["hike", undefined]);
    const save = async (icon: string | null) => (await c.tool("save_plan_item", { trip_id: s.id, items: [{ item_id: made.data.items[0].id, icon }] })).data.items[0].icon;
    expect(await save("sights")).toBe("sights");
    expect(await save(null)).toBe("hike");
  });

  it("reads a list sent as a string, and says what it wants when it gets something else", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const sent = await c.tool("save_plan_item", { trip_id: s.id, items: JSON.stringify([{ title: "Swim at the point, and bring the big blue towels" }]) });
    expect(sent.error, sent.text).toBe(false);
    for (const items of ["Swim", { title: "Swim" }, undefined]) {
      const r = await c.tool("save_plan_item", { trip_id: s.id, items });
      expect(r.error).toBe(true);
      expect(r.text).toContain("Send this as a list");
      expect(r.text).not.toContain("characters");
    }
  });

  it("leaves what it wasn't sent, keeps who's in each room, and says whose answers no longer count", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const id = await s.house({ totalCents: 90000, rooms: [{ name: "Loft", bed: "Queen", steps: 12, shower: "own", note: "", people: [s.ids.pat] }] });
    await s.answer(s.pat, id, "room");
    await s.answer(s.pat, id, "cost");
    const r = await c.tool("save_house", { trip_id: s.id, house_id: id, rooms: [{ name: "loft", bed: "Two singles" }, { name: "Den" }] });
    expect(r.data.answersThatNoLongerCount).toBe(1);
    expect((await s.stay(s.robin, id))).toMatchObject({ title: "Blue house", around: "town", shown: true, totalCents: 90000, rooms: [{ name: "loft", bed: "Two singles", steps: 12, shower: "own", people: [s.ids.pat] }, { name: "Den", people: [] }] });
    expect((await c.tool("save_house", { trip_id: s.id, house_id: id, total: 100 })).text).toContain("which currency");
  });

  it("follows the same rules as the app for someone who isn't planning", async () => {
    const s = await trip();
    const c = await connect(s, s.pat);
    const refused = async (name: string, args: object) => expect((await c.tool(name, { trip_id: s.id, ...args })).error, name).toBe(true);
    await refused("save_house", { title: "Mine" });
    await refused("save_plan_item", { items: [{ title: "Whales", day: "2027-07-11" }] });
    await refused("save_plan_item", { items: [{ title: "Whales", still_to_book: true }] });
    await refused("ask_question", { title: "Which?", options: ["A", "B"] });
    await refused("add_good_to_know", { lines: ["Hello"] });
    const [idea] = (await c.tool("save_plan_item", { trip_id: s.id, items: [{ title: "Whales" }] })).data.items;
    expect(idea).toMatchObject({ title: "Whales", saidTheyreIn: ["Pat"] });
    await s.robin.ok("PATCH", `${s.T}/items/${idea.id}`, { day: "2027-07-11" });
    await refused("remove_plan_item", { item_id: idea.id });
    await refused("set_coming", { item_id: idea.id, coming: true, person: "Lee" });
    const planner = await connect(s, s.robin);
    expect((await planner.tool("set_coming", { trip_id: s.id, item_id: idea.id, coming: false, person: "Lee" })).error).toBe(false);
    expect((await s.view(s.lee)).items[0].out).toEqual([s.ids.lee]);
  });

  it("says so instead of dropping what doesn't fit", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const say = async (name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(true); return r.text; };
    expect(await say("save_plan_item", { items: [{ title: "Dinner", at: "18:00" }] })).toContain("needs a day");
    expect(await say("save_plan_item", { items: [{ title: "Dinner", book_by: "2027-05-01" }] })).toContain("still_to_book");
    expect(await say("save_plan_item", { items: [{ title: "Dinner", day: "2027-09-01" }] })).toContain("isn't part of the trip");
    expect(await say("add_cost", { title: "Gas", amount: 60, currency: "CAD", paid_by: "Zed" })).toContain("Robin, Pat, Lee");
  });

  it("adds a flight, then books it, a cost, a list and a note", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const { items: [{ id }] } = (await c.tool("save_plan_item", { trip_id: s.id, items: [{ kind: "flight", title: "Fly home", day: "2027-07-17", at: "16:20", still_to_book: true, book_by: "2027-04-01" }] })).data;
    const booked = (await c.tool("save_plan_item", { trip_id: s.id, items: [{ item_id: id, still_to_book: false, confirmation: "QX9M4B" }] })).data.items[0];
    expect(booked).toMatchObject({ title: "Fly home", at: "16:20", confirmation: "QX9M4B" });
    expect(booked.stillToBook ?? booked.bookBy).toBeUndefined();
    await c.tool("add_cost", { trip_id: s.id, title: "Gas", amount: 43.1, currency: "CAD", paid_by: "me", for: ["robin", "Pat"] });
    expect((await c.tool("add_to_list", { trip_id: s.id, list: "buy", things: ["Coffee", "Bread", "coffee"] })).text).toContain("Added 2. 1 already");
    await c.tool("add_good_to_know", { trip_id: s.id, lines: ["Car help: 555-0100"] });
    await c.tool("add_good_to_know", { trip_id: s.id, lines: ["Ferry: 555-0101"] });
    const v = await s.view(s.pat);
    expect(v.costs).toMatchObject([{ title: "Gas", cents: 4310, paidBy: s.ids.robin, split: [s.ids.robin, s.ids.pat] }]);
    expect(v.packing.map((p) => [p.title, p.buy])).toEqual([["Coffee", true], ["Bread", true]]);
    expect(v.notes).toBe("Car help: 555-0100\nFerry: 555-0101");
  });

  it("says how firm something is, and doesn't count a skipped one", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const [made] = (await c.tool("save_plan_item", { trip_id: s.id, items: [{ title: "Warm-up", day: "2027-07-11", status: "skipped", still_to_book: true }] })).data.items;
    expect(made).toMatchObject({ status: "skipped" });
    expect(made.stillToBook).toBeUndefined();
    const { data } = await c.tool("whats_left", { trip_id: s.id, today: "2027-03-01" });
    expect(data.stillToBook ?? []).toEqual([]);
    expect(data.daysWithNothingPlanned).toContain("2027-07-11");
    expect((await c.tool("save_plan_item", { trip_id: s.id, items: [{ title: "Kayaks", status: "optional" }] })).error).toBe(true);
  });

  it("saves several things at once, or none of them", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const save = (items: object[]) => c.tool("save_plan_item", { trip_id: s.id, items });
    const made = await save([{ title: "Whales" }, { title: "Dinner", day: "2027-07-11" }]);
    expect(made.text).toContain("Added 2.");
    const both = await save([{ item_id: made.data.items[0].id, note: "Bring a coat" }, { title: "Hike" }]);
    expect(both.text).toContain("Added 1. Changed 1.");
    const before = await s.view(s.robin);
    const refused = await save([{ title: "Lunch" }, { title: "Ferry", day: "2027-09-01" }]);
    expect(refused.error).toBe(true);
    expect(refused.text).toContain('Item 2 ("Ferry")');
    expect(refused.text).toContain("Nothing was saved.");
    await c.tool("add_good_to_know", { trip_id: s.id, lines: ["Car help: 555-0100", "Ferry: 555-0101"] });
    expect((await c.tool("add_good_to_know", { trip_id: s.id, lines: ["Fine", "x".repeat(4000)] })).error).toBe(true);
    const after = await s.view(s.robin);
    expect(after.items).toEqual(before.items);
    expect(after.notes).toBe("Car help: 555-0100\nFerry: 555-0101");
  });

  it("drafts days before there are dates, and adds what's expected to be spent", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const ok = async (name: string, args: object) => { const r = await c.tool(name, args); expect(r.error, r.text).toBe(false); return r; };
    const costs = [{ title: "Car", amount: 600, currency: "CAD" }, { title: "Food", amount: 50, each: true, currency: "CAD", for: ["me", "Pat"] }];
    const { planned_ids } = (await ok("add_planned_cost", { trip_id: s.id, costs })).data;
    await ok("change_planned_cost", { trip_id: s.id, planned_id: planned_ids[0], amount: 900 });
    expect((await ok("get_lists_and_costs", { trip_id: s.id })).data).toMatchObject({ planned: [{ title: "Car", amount: 900 }, { title: "Food", amount: 100, each: 50 }], yourShareOfPlanned: [{ amount: 350, currency: "CAD" }], toBeEven: [] });
    await ok("remove_planned_cost", { trip_id: s.id, planned_id: planned_ids[1] });

    const id = (await ok("get_trip", { trip_id: s.id })).data.id;
    s.db.prepare("UPDATE trips SET starts_on = '', ends_on = '' WHERE id = ?").run(id);
    await ok("save_plan_item", { trip_id: s.id, items: [{ title: "Fly out", draft_day: 1, at: "16:20" }, { title: "Whales" }] });
    await ok("change_trip", { trip_id: s.id, draft_days: 2 });
    const { data } = await ok("get_trip", { trip_id: s.id });
    expect(data.draft).toMatchObject([{ draftDay: 1, plan: [{ title: "Fly out" }] }, { draftDay: 2, plan: [] }]);
    expect(data.ideas.map((i: { title: string }) => i.title)).toEqual(["Whales"]);
  });

  it("leaves someone who has gone home out of a new cost, a car and a later room, and says who it was split between", async () => {
    const s = await trip();
    let c = await connect(s, s.robin);
    // Being connected runs out, so it's done again on another day.
    const on = async (at: string) => { s.clock.now = new Date(at); c = await connect(s, s.robin); };
    const ok = async (name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r.data; };
    const house = await s.house({ checkIn: "2027-07-14", checkOut: "2027-07-17", rooms: [{ name: "Loft", shower: "shared", people: [s.ids.pat, s.ids.lee] }] });
    const { car_id } = await ok("save_car", { title: "The van", driver: "me", seats: 3 });
    await ok("ride_in_car", { car_id, person: "Pat", riding: true });
    await s.pat.ok("PATCH", `${s.T}/people/${s.ids.pat}`, { leaves: "2027-07-14" });
    expect((await ok("get_house", { house_id: house })).rooms[0].people).toEqual(["Lee"]);
    const cost = async (more: object = {}) => (await ok("add_cost", { title: "Dinner", amount: 60, currency: "CAD", paid_by: "me", ...more })).split_between;
    // It's already the 15th in UTC, and still Pat's last day at home.
    await on("2027-07-15T01:00:00Z");
    expect(await cost()).toEqual(["Robin", "Pat", "Lee"]);
    expect((await ok("get_trip", {})).cars[0]).toMatchObject({ seatsOpen: 1, inIt: ["Robin", "Pat"] });
    await on("2027-07-16T01:00:00Z");
    expect(await cost()).toEqual(["Robin", "Lee"]);
    expect(await cost({ for: ["me", "Pat"] })).toEqual(["Robin", "Pat"]);
    expect((await ok("get_trip", {})).cars[0]).toMatchObject({ seatsOpen: 2, inIt: ["Robin"] });
    await ok("add_planned_cost", { costs: [{ title: "Gas", amount: 40, currency: "CAD" }] });
    expect((await s.view(s.robin)).planned[0].split).toEqual([s.ids.robin, s.ids.lee]);
  });

  it("isn't given how people are paid", async () => {
    const s = await trip();
    await s.robin.ok("PUT", `${s.T}/pay`, { venmo: "robin-secret" });
    const c = await connect(s, s.robin);
    for (const name of ["get_trip", "get_lists_and_costs", "whats_left"]) {
      const r = await c.tool(name, name === "whats_left" ? { trip_id: s.id, today: "2027-03-01" } : { trip_id: s.id });
      expect([r.error, r.text.includes("robin-secret")]).toEqual([false, false]);
    }
  });

  it("says someone just added can't see the trip yet", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    expect((await c.tool("add_person", { trip_id: s.id, name: "Sam" })).text).toContain("can't see the trip until");
    expect((await c.tool("get_trip", { trip_id: s.id })).data.people.at(-1)).toMatchObject({ name: "Sam", hasOpenedIt: false });
  });

  it("fixes and deletes costs, list things and notes, and records a payback", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const ok = async (name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r; };
    await ok("add_cost", { title: "Gas", amount: 60, currency: "CAD", paid_by: "me", for: ["Robin", "Pat"] });
    await ok("add_cost", { title: "Paid back", amount: 30, currency: "CAD", paid_by: "Pat", for: ["Robin"], payback: true });
    expect(JSON.stringify(await ok("add_cost", { title: "Paid back", amount: 30, currency: "CAD", paid_by: "Pat", for: ["Robin"], payback: true }))).toContain("already marked as paid");
    const costs = async () => (await s.view(s.robin)).costs.sort((x, y) => Number(x.payback) - Number(y.payback));
    const [gas, back] = await costs();
    await ok("change_cost", { cost_id: gas.id, amount: 43.1 });
    await ok("change_cost", { cost_id: back.id, amount: 21.55 });
    expect(await costs()).toMatchObject([
      { title: "Gas", cents: 4310, currency: "CAD", paidBy: s.ids.robin, split: [s.ids.robin, s.ids.pat], payback: false },
      { cents: 2155, paidBy: s.ids.pat, split: [s.ids.robin], payback: true },
    ]);
    await ok("remove_cost", { cost_id: back.id });
    expect((await s.view(s.robin)).costs).toHaveLength(1);

    await ok("add_to_list", { list: "buy", things: ["Coffee", "Bread"] });
    await ok("remove_from_list", { thing_id: (await s.view(s.robin)).packing[0].id });
    expect((await s.view(s.robin)).packing.map((p) => p.title)).toEqual(["Bread"]);

    for (const line of ["Car help: 555-0100", "Ferry: 555-0101"]) await ok("add_good_to_know", { lines: [line] });
    await ok("change_good_to_know", { line: "Car help: 555-0100", new_line: "Car help: 555-0199" });
    await ok("change_good_to_know", { line: "Ferry: 555-0101", new_line: null });
    expect((await s.view(s.robin)).notes).toBe("Car help: 555-0199");
    expect((await c.tool("change_good_to_know", { trip_id: s.id, line: "Not there", new_line: null })).error).toBe(true);
  });

  it("settles and deletes a question, and takes dates off the list", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const ok = async (name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r; };
    await ok("ask_question", { title: "Dinner?", options: ["Fish", "Pizza"] });
    const [q] = (await s.view(s.robin)).questions;
    expect((await c.tool("settle_question", { trip_id: s.id, question_id: q.id, decided: "Soup" })).text).toContain("Fish, Pizza");
    await ok("settle_question", { question_id: q.id, decided: "pizza" });
    expect((await s.view(s.robin)).questions[0].settled).toBe(1);
    await ok("settle_question", { question_id: q.id, decided: null });
    expect((await s.view(s.robin)).questions[0].settled).toBeNull();
    await ok("remove_question", { question_id: q.id });
    expect((await s.view(s.robin)).questions).toEqual([]);

    await ok("add_dates", { choices: [{ from: "2027-10-01", to: "2027-10-04" }] });
    const [choice] = (await ok("get_trip", {})).data.datesPeopleAreChoosingFrom.bestFirst;
    await ok("remove_dates", { choice_id: choice.id });
    expect((await s.view(s.robin)).dates.choices).toEqual([]);
  });

  it("only lets someone who isn't planning fix what's theirs", async () => {
    const s = await trip();
    const [robin, pat] = [await connect(s, s.robin), await connect(s, s.pat)];
    await robin.tool("add_cost", { trip_id: s.id, title: "Gas", amount: 60, currency: "CAD", paid_by: "me" });
    await robin.tool("ask_question", { trip_id: s.id, title: "Dinner?", options: ["Fish", "Pizza"] });
    await robin.tool("add_good_to_know", { trip_id: s.id, lines: ["Hello"] });
    await robin.tool("add_dates", { trip_id: s.id, choices: [{ from: "2027-10-01", to: "2027-10-04" }] });
    const v = await s.view(s.robin);
    const refused = async (name: string, args: object) => expect((await pat.tool(name, { trip_id: s.id, ...args })).error, name).toBe(true);
    await refused("change_cost", { cost_id: v.costs[0].id, amount: 1 });
    await refused("remove_cost", { cost_id: v.costs[0].id });
    await refused("settle_question", { question_id: v.questions[0].id, decided: "Fish" });
    await refused("remove_question", { question_id: v.questions[0].id });
    await refused("remove_dates", { choice_id: v.dates.choices[0].id });
    await refused("change_good_to_know", { line: "Hello", new_line: null });
    expect(await s.view(s.robin)).toEqual(v);
  });

  it("saves what somebody told a planner, never over their own answer and never about a house", async () => {
    const s = await trip();
    const [c, pats] = [await connect(s, s.robin), await connect(s, s.pat)];
    const ok = async (name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r.data; };
    await ok("change_person", { person: "Lee", uses_the_app: "no" });
    await ok("add_person", { name: "Bo" });
    await ok("change_person", { person: "Bo", uses_the_app: "child" });
    await ok("add_dates", { choices: [{ from: "2027-10-01", to: "2027-10-04" }] });
    await ok("ask_question", { title: "Dinner?", options: ["Fish", "Pizza"] });
    const thing = (await s.robin.ok("POST", `${s.T}/packing`, { title: "Cooler" })).packing[0].id;
    const house = await s.house();
    const v = await s.view(s.robin), dates = { answers: [{ choice_id: v.dates.choices[0].id, answer: "works" }] }, dinner = { question_id: v.questions[0].id, choice: "Pizza" };
    const waiting = async () => (await ok("whats_left", { today: "2027-03-01" })).waitingForOthers;
    const before = await waiting();
    // Nobody waits for the child, and Lee is asked in person rather than sent a link.
    expect(before.map((w: { person: string }) => w.person)).toEqual(["Pat", "Lee"]);
    expect(before[1].how).toContain("They don't use the app");
    expect(before[1].reminder).toBeUndefined();
    await ok("answer_dates", { person: "Lee", ...dates });
    await ok("vote", { person: "Lee", ...dinner });
    expect((await c.tool("set_wants", { trip_id: s.id, person: "Lee", around: "town" })).text).toContain("neighbors, stairs, shower");
    expect((await ok("set_wants", { person: "Lee", around: "town", neighbors: "fine", stairs: "few", shower: "own" })).stillToAsk).toContain("What they can spend");
    expect((await c.tool("set_wants", { trip_id: s.id, person: "Lee", most_a_night: 90 })).text).toContain("currency together");
    await ok("set_wants", { person: "Lee", most_a_night: 90, currency: "CAD" });
    await ok("say_bringing", { person: "Lee", thing_id: thing, bringing: true });
    const t = await ok("get_trip", {});
    expect(t.people.slice(2)).toMatchObject([{ name: "Lee", usesTheApp: false, wantsSaidBy: "Robin" }, { name: "Bo", child: true }]);
    expect(t.datesPeopleAreChoosingFrom.bestFirst[0]).toMatchObject({ works: ["Lee"], hasntAnswered: ["Robin", "Pat"], answeredByAPlanner: ["Robin for Lee"] });
    expect(t.questions[0].answeredByAPlanner).toEqual(["Robin for Lee"]);
    expect((await s.view(s.robin)).packing[0].broughtBy).toBe(s.ids.lee);
    // Only the house is left, and that's for the app.
    expect((await waiting())[1].left).toEqual(["1 place to stay to look at"]);
    const { tools } = (await rpc(s, c.tokens.access_token, "tools/list")).json.result;
    expect(tools.filter((x: { description: string }) => /answer/i.test(x.description) && /works for (me|them)/i.test(x.description))).toEqual([]);
    // Somebody's own answer stays, and nobody else can answer for them.
    await pats.tool("answer_dates", { trip_id: s.id, answers: [{ ...dates.answers[0], answer: "no" }] });
    expect((await c.tool("answer_dates", { trip_id: s.id, person: "Pat", ...dates })).text).toBe("Pat already answered that, so only Pat can change it.");
    for (const [name, args] of [["answer_dates", dates], ["vote", dinner], ["set_wants", { around: "town", neighbors: "fine", stairs: "few", shower: "own" }], ["say_bringing", { thing_id: thing, bringing: false }]] as const) expect((await pats.tool(name, { trip_id: s.id, person: "Lee", ...args })).error, name).toBe(true);
    // A cost for everyone leaves the child out, unless they're named.
    await ok("add_cost", { title: "Boat", amount: 90, currency: "USD", paid_by: "me" });
    expect((await s.view(s.robin)).costs[0].split).toEqual([s.ids.robin, s.ids.pat, s.ids.lee]);
    // Answered in the app, a house says who gave the answer.
    const key = (await s.view(s.robin)).stays[0].keysFor![s.ids.lee].cost;
    await s.robin.ok("PUT", `${s.T}/stays/${house}/answers`, { part: "cost", answer: "works", key, person: s.ids.lee });
    expect((await ok("get_house", { house_id: house })).answers).toMatchObject([{ person: "Lee", answeredForThemBy: "Robin" }]);
  });
  it("gives a hotel's one answer for each person, to planners alone", async () => {
    const s = await trip(), id = await s.house({ kind: "hotel", totalCents: 54000, currency: "EUR" });
    const c = await connect(s, s.robin), pats = await connect(s, s.pat);
    const get = async (who: typeof c) => JSON.parse((await who.tool("get_house", { trip_id: s.id, house_id: id })).text);
    const say = async (b: typeof s.pat, body: object) => b.ok("PUT", `${s.T}/stays/${id}/answers`, { whole: true, key: (await s.stay(b, id)).whole, ...body });
    await say(s.pat, { answer: "no", bothers: ["where", "cost"], note: "Too far out" });
    await say(s.lee, { answer: "works" });
    const now = await get(c);
    expect(now.answers).toEqual([{ person: "Pat", answer: "Doesn't work", bothersThem: ["Where it is", "What it costs"], note: "Too far out" }, { person: "Lee", answer: "Works for me" }]);
    expect(JSON.stringify(now)).not.toMatch(/wholeFor|"whole"/);
    expect((await get(pats)).answers).toEqual([{ person: "Pat", answer: "Doesn't work", bothersThem: ["Where it is", "What it costs"], note: "Too far out" }]);
    await s.robin.ok("PATCH", `${s.T}/stays/${id}`, { totalCents: 60000 });
    expect((await get(c)).answers).toEqual([{ person: "Pat", changedSinceTheyAnswered: true }, { person: "Lee", changedSinceTheyAnswered: true }]);
  });
  it("saves their own dates, vote and wants, and a planner's calls", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const ok = async (name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r; };
    await ok("add_dates", { choices: [{ from: "2027-10-01", to: "2027-10-04" }] });
    const [choice] = (await s.view(s.robin)).dates.choices;
    await ok("answer_dates", { answers: [{ choice_id: choice.id, answer: "works" }], note: "Any week" });
    expect((await s.view(s.pat)).dates).toMatchObject({ choices: [{ answers: [{ personId: s.ids.robin, answer: "works" }] }], notes: [{ text: "Any week" }] });
    await ok("pick_dates", { choice_id: choice.id });
    expect((await s.view(s.pat)).startsOn).toBe("2027-10-01");
    await ok("ask_dates_again", {});
    expect((await s.view(s.pat)).dates.asking).toBe(true);
    await ok("change_trip", { title: "The north coast", scene: "mountains" });
    expect(await s.view(s.pat)).toMatchObject({ title: "The north coast", scene: "mountains", startsOn: "2027-10-01", endsOn: "2027-10-04" });
    await ok("ask_question", { title: "Dinner?", options: ["Fish", "Pizza"] });
    await ok("vote", { question_id: (await s.view(s.robin)).questions[0].id, choice: "fish" });
    expect((await s.view(s.robin)).questions[0].mine).toBe(0);
    expect((await c.tool("set_wants", { trip_id: s.id, around: "nature" })).text).toContain("neighbors, stairs, shower");
    await ok("set_wants", { around: "nature", neighbors: "far", stairs: "few", shower: "own" });
    await ok("set_wants", { around: "town" });
    expect((await s.view(s.robin)).people[0].wants).toEqual({ around: "town", neighbors: "far", stairs: "few", shower: "own", more: "" });
    await ok("add_person", { name: "Sam" });
    await ok("change_person", { person: "Sam", name: "Sam B", planner: true });
    expect((await s.view(s.robin)).people.at(-1)).toMatchObject({ name: "Sam B", planner: true });
    await ok("remove_person", { person: "Sam B" });
    expect((await s.view(s.robin)).people).toHaveLength(3);
    await ok("add_to_list", { list: "bring", things: ["Cooler"] });
    await ok("say_bringing", { thing_id: (await s.view(s.robin)).packing[0].id, bringing: true });
    expect((await s.view(s.pat)).packing[0].broughtBy).toBe(s.ids.robin);

    const added = (await ok("save_souvenir", { for: "someone", who: "Grandpa", what: "Tea" })).data.thing_id;
    await ok("save_souvenir", { thing_id: added, paid: 12.5, currency: "CAD" });
    await ok("check_off", { thing_id: added, done: true });
    expect((await ok("get_lists_and_costs", {})).data.yourSouvenirs).toMatchObject([{ for: "Grandpa", what: "Tea", paid: 12.5, got: true }]);
    expect((await s.view(s.pat)).souvenirs).toEqual([]);
    const magnet = (await ok("save_souvenir", { for: "everyone", what: "Magnet" })).data.thing_id;
    await ok("say_bringing", { thing_id: magnet, bringing: true });
    expect((await s.view(s.pat)).souvenirs).toMatchObject([{ what: "Magnet", getBy: s.ids.robin }]);
    await ok("remove_from_list", { thing_id: magnet });
    expect((await s.view(s.pat)).souvenirs).toEqual([]);
  });

  it("shows a place, moves people between rooms, and deletes it", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const ok = async (name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r; };
    const id = (await ok("save_house", { title: "Red cottage", rooms: [{ name: "Loft", people: ["Pat", "me"] }] })).data.id;
    await ok("save_house", { house_id: id, shown: true, map_spot: { lat: 45.5, lng: -60.25 }, rooms: [{ name: "Den", people: ["Pat"] }, { name: "Loft", rename_to: "Attic" }] });
    expect(await s.stay(s.pat, id)).toMatchObject({ lat: 45.5, lng: -60.25, rooms: [{ name: "Attic", people: [s.ids.robin] }, { name: "Den", people: [s.ids.pat] }] });
    await ok("save_house", { house_id: id, map_spot: null, remove_rooms: ["den"] });
    expect(await s.stay(s.pat, id)).toMatchObject({ lat: null, rooms: [{ name: "Attic" }] });
    await s.robin.raw("POST", `${s.T}/stays/${id}/photos?kind=road`, PNG);
    const [picture] = (await ok("get_house", { house_id: id })).data.pictures;
    await ok("remove_picture", { picture_id: picture.id });
    expect((await s.stay(s.robin, id)).photos).toEqual([]);
    await ok("remove_house", { house_id: id });
    expect((await s.view(s.robin)).stays).toEqual([]);
  });

  it("won't fetch a picture from a private address", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const id = await s.house();
    for (const url of ["http://example.com/a.png", "https://127.0.0.1/a.png", "https://[fdaa::1]/a.png", "https://169.254.169.254/x", "https://localhost/a.png", "https://example.com:8443/a.png"]) {
      expect((await c.tool("add_picture", { trip_id: s.id, house_id: id, url, shows: "road" })).text, url).toContain("Couldn't get that picture");
    }
    for (const ip of ["10.0.0.1", "192.168.1.1", "::1", "::ffff:7f00:1", "fd00::1"]) expect(isPublicAddress(ip), ip).toBe(false);
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect((await s.stay(s.robin, id)).photos).toEqual([]);
  });

  it("moves and removes the photo at the top of the trip", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const set = (args: object) => c.tool("set_trip_photo", { trip_id: s.id, ...args });
    expect((await set({ which_part: 10 })).text).toContain("no photo");
    expect((await set({ url: "https://127.0.0.1/a.png" })).text).toContain("Couldn't get that picture");
    await s.robin.raw("POST", `${s.T}/photo`, PNG);
    expect((await set({ which_part: 10 })).error).toBe(false);
    expect((await c.tool("get_trip", { trip_id: s.id })).data.photoAtTop).toEqual({ which_part: 10 });
    expect((await set({ remove: true })).error).toBe(false);
    expect((await s.view(s.robin)).photo).toBeNull();
  });

  it("starts a trip only for someone who's signed in, who can then open it", async () => {
    const s = await trip();
    const unsigned = await connect(s, s.pat);
    expect((await unsigned.tool("start_trip", { title: "The lake", your_name: "Pat" })).error).toBe(true);
    const email = "lee@example.com";
    await s.lee.ok("POST", "/sign-in", { email, trip: s.id });
    await s.lee.ok("POST", "/sign-in/code", { email, code: s.codeFor(email) });
    const c = await connect(s, s.lee);
    const { data } = await c.tool("start_trip", { title: "The lake", your_name: "Lee", others: ["Pat"] });
    expect((await s.lee.ok("GET", `/trips/${data.trip_id}`)).title).toBe("The lake");
    expect((await c.tool("get_trips")).data.trips).toHaveLength(2);
  });

  it("keeps a planner's calls to planners", async () => {
    const s = await trip();
    const c = await connect(s, s.pat);
    const id = await s.house();
    const v = await s.view(s.robin);
    const calls: [string, object][] = [["change_trip", { title: "Mine" }], ["add_person", { name: "Sam" }], ["change_person", { person: "Lee", name: "Leigh" }], ["change_person", { person: "me", planner: true }], ["remove_person", { person: "Lee" }], ["remove_house", { house_id: id }], ["save_house", { house_id: id, shown: false }], ["add_picture", { house_id: id, url: "https://example.com/a.png", shows: "road" }], ["set_trip_photo", { url: "https://example.com/a.png" }], ["set_trip_photo", { remove: true }], ["ask_dates_again", {}]];
    for (const [name, args] of calls) expect((await c.tool(name, { trip_id: s.id, ...args })).text, name).toContain("planning");
    expect(await s.view(s.robin)).toEqual(v);
  });

  it("adds dates to choose from on a trip without any, and can't answer or pick", async () => {
    const s = setup();
    const robin = s.browser();
    const { id } = await robin.ok("POST", "/trips", { title: "The lake", name: "Robin", others: ["Pat"] });
    const { people } = await robin.ok("GET", `/trips/${id}`);
    const pat = s.browser();
    await pat.ok("POST", "/enter", { token: people[1].token });
    const c = await connect(s, robin);
    const choices = [{ from: "2027-10-01", to: "2027-10-04" }, { from: "2027-10-08", to: "2027-10-11" }];
    expect((await c.tool("add_dates", { trip_id: id, choices, answer_by: "2027-08-01" })).text).toContain("Added 2.");
    expect((await c.tool("add_dates", { trip_id: id, choices: [...choices, { from: "2027-10-16", to: "2027-10-17" }] })).text).toContain("Added 1. 2 already on the list.");
    const t = (await c.tool("get_trip", { trip_id: id })).data;
    expect([t.startsOn, t.days, t.nightsWithNothingBooked, t.datesPeopleAreChoosingFrom.answerBy]).toEqual([null, [], [], "2027-08-01"]);
    expect(t.datesPeopleAreChoosingFrom.bestFirst[0]).toEqual({ id: expect.any(String), from: "2027-10-01", to: "2027-10-04", works: [], couldMakeItWork: [], cant: [], hasntAnswered: ["Robin", "Pat"] });
    const left = (await c.tool("whats_left", { trip_id: id, today: "2027-06-01" })).data;
    expect([left.waitingForYou.sayWhichDatesWork, left.waitingForOthers[0].left]).toEqual([true, ["Which dates work", "What they want in a place to stay"]]);
    expect((await (await connect(s, pat)).tool("add_dates", { trip_id: id, choices })).error).toBe(true);
  });

  it("follows someone who signed in to the trips they join later, and never hears an email address", async () => {
    const s = await trip();
    const email = "pat@example.com";
    await s.pat.ok("POST", "/sign-in", { email, trip: s.id });
    await s.pat.ok("POST", "/sign-in/code", { email, code: s.codeFor(email) });
    const c = await connect(s, s.pat);
    expect([(await s.pat.ok("POST", "/connect", { query: c.query })).later, (await s.robin.ok("POST", "/connect", { query: c.query })).later]).toEqual([true, false]);
    const { id } = await s.robin.ok("POST", "/trips", { title: "The lake", name: "Robin", others: ["Pat"] });
    await s.pat.ok("POST", "/enter", { token: (await s.robin.ok("GET", `/trips/${id}`)).people[1].token });
    expect((await c.tool("get_trip", { trip_id: id })).data.title).toBe("The lake");
    const robins = await connect(s, s.robin);
    for (const t of [c, robins]) for (const [tool, args] of [["get_trip", {}], ["whats_left", { today: "2027-06-01" }]] as const) expect((await t.tool(tool, { trip_id: s.id, ...args })).text).not.toContain("example.com");
    const list = await s.pat.ok("GET", `${s.T}/connections`);
    expect(list).toHaveLength(1);
    expect((await s.robin.ok("GET", `/trips/${id}/connections`)).map((x: { id: string }) => x.id)).not.toContain(list[0].id);
    // Off one trip, it still has the other. Disconnected, it has neither.
    await s.robin.ok("POST", `${s.T}/people/${s.ids.pat}/link`, {});
    expect([(await c.tool("get_trip", { trip_id: s.id })).error, (await c.tool("get_trip", { trip_id: id })).error]).toEqual([true, false]);
    const { me } = await s.pat.ok("GET", `/trips/${id}`);
    expect(me).toBeTruthy();
    await s.pat.ok("DELETE", `/trips/${id}/connections/${list[0].id}`);
    expect((await rpc(s, c.tokens.access_token, "tools/list")).status).toBe(401);
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE key_hash LIKE 'app:%'").get()).toMatchObject({ n: 0 });
  });

  it("gives, takes and checks off jobs as the person it acts for", async () => {
    const s = await trip(), [robins, pats] = [await connect(s, s.robin), await connect(s, s.pat)];
    const ok = async (c: typeof robins, name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r.data; };
    const { job_id } = await ok(robins, "save_job", { what: "Ask about parking", who: "Pat", day: "2027-06-01" });
    expect((await ok(pats, "whats_left", { today: "2027-03-01" })).yourJobs).toEqual([{ job_id, what: "Ask about parking", day: "2027-06-01", who: "Pat", givenBy: "Robin" }]);
    const waiting = (await ok(robins, "whats_left", { today: "2027-03-01" })).waitingForOthers.find((w: any) => w.person === "Pat");
    expect([waiting.theirJobs, waiting.reminder]).toEqual([["Ask about parking"], expect.stringContaining("Your job by Tuesday, June 1: Ask about parking.")]);
    expect((await ok(robins, "get_lists_and_costs", {})).jobs).toMatchObject([{ what: "Ask about parking", who: "Pat", hasNotSeenIt: true }]);
    for (const args of [{ job_id, what: "Something else" }, { what: "Get ice", who: "Lee" }]) expect((await pats.tool("save_job", { trip_id: s.id, ...args })).error).toBe(true);
    expect((await pats.tool("save_job", { trip_id: s.id, job_id, cannot_because: "Away" })).text).toContain("who: null");
    await ok(pats, "save_job", { job_id, who: null, cannot_because: "Away that week" });
    expect((await ok(robins, "whats_left", { today: "2027-03-01" })).jobsNobodyIsDoing).toMatchObject([{ who: "nobody", cannotDoIt: { who: "Pat", because: "Away that week" } }]);
    expect(JSON.stringify(await ok(pats, "whats_left", { today: "2027-03-01" }))).not.toContain("Away that week");
    await ok(pats, "save_job", { job_id, who: "me" });
    await ok(pats, "check_off", { thing_id: job_id, done: true });
    expect((await s.view(s.robin)).jobs).toMatchObject([{ who: s.ids.pat, done: true }]);
    expect((await pats.tool("remove_from_list", { trip_id: s.id, thing_id: job_id })).error).toBe(true);
    await ok(robins, "remove_from_list", { thing_id: job_id });
    expect((await s.view(s.robin)).jobs).toEqual([]);
  });
  it("says something is booked, or that they can't, for whoever is down for it", async () => {
    const s = await trip(), [robins, pats] = [await connect(s, s.robin), await connect(s, s.pat)];
    const ok = async (c: typeof robins, name: string, args: object) => { const r = await c.tool(name, { trip_id: s.id, ...args }); expect(r.error, r.text).toBe(false); return r.data; };
    await ok(robins, "save_plan_item", { items: [{ title: "Ferry", still_to_book: true, booked_by: "Pat" }] });
    const item_id = (await s.view(s.robin)).items[0].id;
    await ok(pats, "say_booked", { item_id, cannot_book: true, cannot_because: "No card" });
    expect((await ok(robins, "whats_left", { today: "2027-03-01" })).stillToBook).toMatchObject([{ title: "Ferry", cannotBookIt: { who: "Pat", because: "No card" } }]);
    for (const args of [{}, { cannot_book: true }]) expect((await pats.tool("say_booked", { trip_id: s.id, item_id, ...args })).error).toBe(true);
    await ok(robins, "save_plan_item", { items: [{ item_id, booked_by: "Pat" }] });
    await ok(pats, "say_booked", { item_id, confirmation: "HM-1" });
    expect((await s.view(s.robin)).items[0]).toMatchObject({ book: false, booker: null, confirmation: "HM-1" });
  });
  it("has no tool for answering about a house, or for links", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const { json } = await rpc(s, c.tokens.access_token, "tools/list");
    expect(json.result.tools.map((t: { name: string }) => t.name).sort()).toEqual(["add_comment", "add_cost", "add_dates", "add_good_to_know", "add_person", "add_picture", "add_planned_cost", "add_to_list", "answer_dates", "ask_dates_again", "ask_question", "change_cost", "change_good_to_know", "change_person", "change_planned_cost", "change_trip", "check_off", "delete_trip", "get_house", "get_lists_and_costs", "get_sent_in", "get_trip", "get_trips", "mark_changes", "message_to_send", "pick_dates", "put_person_back", "remove_car", "remove_comment", "remove_cost", "remove_dates", "remove_from_list", "remove_house", "remove_person", "remove_pet", "remove_picture", "remove_plan_item", "remove_planned_cost", "remove_question", "remove_sent_in", "remove_stop", "remove_taxi", "ride_in_car", "save_car", "save_house", "save_job", "save_pet", "save_plan_item", "save_ride", "save_souvenir", "save_stop", "save_taxi", "say_booked", "say_bringing", "say_fine", "say_not_coming", "set_coming", "set_day_note", "set_travel", "set_trip_photo", "set_wants", "settle_question", "share_money", "start_trip", "tomorrow", "vote", "whats_changed", "whats_left"]);
  });
});

it("says when to leave and what looks like a mistake, and takes off what they say is fine", async () => {
  const camp = { lat: 37.2, lng: -112.99, zone: "America/Denver", name: "Campground Road" };
  const s = await trip({ maps: { find: async () => camp, zone: async () => camp.zone, drive: async () => 160 } }), trip_id = s.id, c = await connect(s, s.robin), today = "2027-06-01";
  await s.house({ title: "Watchman campground", address: "Campground Road, Springdale", checkIn: "2027-07-10", checkOut: "2027-07-17", booked: true });
  const flight = { kind: "flight", title: "Fly home", day: "2027-07-17", at: "04:05", until: "09:40", from: "Las Vegas (LAS)", to: "Chicago (ORD)" };
  const { data } = await c.tool("save_plan_item", { trip_id, items: [flight] });
  expect(data.items[0].leaveBy).toEqual({ day: "2027-07-17", at: "00:15", from: "Watchman campground", driving: "about 2 hours 40 minutes" });
  expect(data.toCheck).toMatchObject([{ warning: "You'd have to leave at 12:15 AM" }]);
  const [w] = (await c.tool("whats_left", { trip_id, today })).data.travelToCheck;
  expect(w.why).toContain("Your flight leaves Las Vegas at 4:05 AM.");
  // Someone who isn't planning it is told when to leave, and not what to check.
  const pat = await connect(s, s.pat);
  expect((await pat.tool("whats_left", { trip_id, today })).data.travelToCheck).toBeUndefined();
  expect((await pat.tool("say_fine", { trip_id, key: w.key })).error).toBe(true);
  expect(JSON.stringify((await pat.tool("get_trip", { trip_id })).data)).toContain('"leaveBy":{"day":"2027-07-17","at":"00:15"');
  expect((await c.tool("say_fine", { trip_id, key: w.key })).text).toBe("Taken off the list.");
  expect((await c.tool("whats_left", { trip_id, today })).data.travelToCheck ?? []).toEqual([]);
});

it("says when someone is in for two things at the same time, to that person", async () => {
  const s = await trip(), trip_id = s.id, c = await connect(s, s.robin);
  const added = await c.tool("save_plan_item", { trip_id, items: [{ title: "Walk", day: "2027-07-11", at: "14:00" }, { title: "Kayak", day: "2027-07-11", at: "14:30" }] });
  const [walk, kayak] = (await s.view(s.robin)).items;
  expect(added.error).toBe(false);
  expect((await c.tool("set_coming", { trip_id, item_id: walk.id, coming: true })).text).toBe("Saved.");
  expect((await c.tool("set_coming", { trip_id, item_id: kayak.id, coming: true })).text).toContain('"youreAlsoInForThen":["Walk"]');
  expect((await c.tool("get_trip", { trip_id })).text).toContain('"youreAlsoInForThen":["Kayak"]');
});

it("says what others changed, and what it changes itself is written down too", async () => {
  const s = await trip(), trip_id = s.id, later = () => { s.clock.now = new Date(s.clock.now.getTime() + 60_000); };
  const [c, pats] = [await connect(s, s.robin), await connect(s, s.pat)];
  later();
  await c.tool("save_plan_item", { trip_id, items: [{ title: "Boat ride", kind: "do", day: "2027-07-11", at: "14:00" }] });
  const { data } = await pats.tool("whats_changed", { trip_id });
  expect(data).toEqual({ newToThem: [{ what: "New on the plan: Boat ride", more: ["Sunday, July 11 at 2:00 PM"], by: "Robin added it", at: s.clock.now.toISOString() }] });
  expect((await c.tool("whats_changed", { trip_id })).data).toMatchObject({ textForTheGroup: expect.stringContaining("Boat ride, on Sunday, July 11 at 2:00 PM.") });
  expect((await c.tool("whats_changed", { trip_id, everything: true })).data.everything).toMatchObject([{ by: "You added it" }]);
  // Nothing in it can be used to get in.
  expect((await c.tool("whats_changed", { trip_id })).text).not.toContain(s.token);
  expect((await pats.tool("mark_changes", { trip_id, sent_to_group: true })).error).toBe(true);
  await pats.tool("mark_changes", { trip_id });
  expect((await pats.tool("whats_changed", { trip_id })).data).toEqual({});
  await c.tool("mark_changes", { trip_id, sent_to_group: true });
  const told = (await c.tool("whats_changed", { trip_id })).data;
  expect([told.textForTheGroup, told.groupLastSentThis]).toEqual([undefined, `${s.clock.now.toISOString()}, by Robin`]);
  await pats.tool("say_not_coming", { trip_id, not_coming: true });
  expect(s.mail).toEqual([]);
});

it("takes someone off a trip a cost at a time, says what that leaves, and puts them back", async () => {
  const s = await trip();
  const [c, pats] = [await connect(s, s.robin), await connect(s, s.pat)], trip_id = s.id;
  const add = async (title: string, amount: number, paid_by: string) => (await c.tool("add_cost", { trip_id, title, amount, currency: "CAD", paid_by, for: ["Robin", "Pat", "Lee"] })).data.cost_id as string;
  const [, wood] = [await add("Deposit", 600, "me"), await add("Firewood", 60, "Pat")];
  await c.tool("save_car", { trip_id, title: "Pat's car", driver: "Pat", seats: 4 });
  expect((await pats.tool("say_not_coming", { trip_id, not_coming: true, note: "I'll still pay for the deposit" })).error).toBe(false);
  expect((await c.tool("get_trip", { trip_id })).data.people[1].saysTheyreNotComing).toBe("I'll still pay for the deposit");
  expect((await c.tool("remove_person", { trip_id, person: "Pat", doesnt_pay_for: ["nope"] })).text).toContain(`Firewood (${wood})`);
  expect((await s.view(s.robin)).people).toHaveLength(3);
  const off = await c.tool("remove_person", { trip_id, person: "Pat", doesnt_pay_for: [wood] });
  expect(off.data).toEqual({ stillPaysFor: ["Deposit"], owes: [{ from: "Pat", to: "Robin", amount: 140, currency: "CAD" }], whatElseChanged: ["Pat's car has no driver"] });
  expect((await c.tool("get_trip", { trip_id })).data).toMatchObject({ people: [{ name: "Robin" }, { name: "Lee" }], notComingAnymore: ["Pat"] });
  // They can still be paid back, and can't be given anything to do.
  expect((await c.tool("add_cost", { trip_id, title: "Paid back", amount: 140, currency: "CAD", paid_by: "Pat", for: ["Robin"], payback: true })).error).toBe(false);
  expect((await c.tool("set_travel", { trip_id, person: "Pat", way: "there", how: "fly" })).text).toContain("put_person_back");
  expect((await pats.tool("put_person_back", { trip_id, person: "Pat" })).error).toBe(true);
  expect((await c.tool("put_person_back", { trip_id, person: "Sam" })).text).toContain("Not coming: Pat.");
  expect((await c.tool("put_person_back", { trip_id, person: "pat" })).error).toBe(false);
  expect((await pats.tool("get_trip", { trip_id })).data.cars[0].driver).toBe("Pat");
});

it("says how someone's getting there and who's in which car, as them", async () => {
  const s = await trip();
  const c = await connect(s, s.pat);
  await c.tool("set_travel", { trip_id: s.id, person: "me", way: "there", how: "fly", at: "12:40" });
  const { data } = await c.tool("save_car", { trip_id: s.id, title: "The van", driver: "me", seats: 5 });
  expect((await c.tool("ride_in_car", { trip_id: s.id, car_id: data.car_id, person: "Lee", riding: true })).error).toBe(true);
  expect((await c.tool("get_trip", { trip_id: s.id })).data).toMatchObject({ gettingThereAndHome: [{ person: "Pat", way: "there", how: "fly", at: "12:40" }], cars: [{ title: "The van", driver: "Pat", seatsOpen: 4, inIt: ["Pat"] }] });
  expect((await c.tool("remove_car", { trip_id: s.id, car_id: data.car_id })).error).toBe(false);
});

describe("flights and currencies from Claude", () => {
  it("saves a flight's details and the trip's currencies", async () => {
    const s = await trip();
    const c = await connect(s, s.robin);
    const trip_id = s.id;
    const saved = await c.tool("save_plan_item", { trip_id, items: [{ kind: "flight", title: "Fly out", day: "2027-07-10", at: "22:00", until: "06:00", from: "Halifax", to: "Gull Cove", airline: "Air Canada", flight_number: "AC 123", lands_days_later: 1 }] });
    expect(saved.data.items[0]).toMatchObject({ from: "Halifax", to: "Gull Cove", airline: "Air Canada", flightNumber: "AC 123", landsDaysLater: 1 });
    expect((await c.tool("change_trip", { trip_id, currencies: ["THB", "MXN"] })).error).toBe(false);
    expect((await c.tool("get_trip", { trip_id })).data.currencies).toEqual(["MXN", "THB"]);
    expect((await c.tool("add_cost", { trip_id, title: "Boat", amount: 1800, currency: "THB", paid_by: "me" })).error).toBe(false);
  });
});

describe("a link Claude is told was sent", () => {
  it("is marked, and whats_left stops asking to send it", async () => {
    const s = await trip();
    await s.robin.ok("POST", `${s.T}/people`, { name: "Sam" });
    const c = await connect(s, s.robin);
    expect((await c.tool("change_person", { trip_id: s.id, person: "Sam", link_sent: true })).error).toBe(false);
    const { data } = await c.tool("whats_left", { trip_id: s.id, today: "2027-03-01" });
    expect(data.waitingForOthers.find((w: { person: string }) => w.person === "Sam").how).toContain("marked as sent");
  });
});

describe("tickets, stops, a rough total and places from Claude", () => {
  it("says what a ticket is called and who it's for, and never gives the file", async () => {
    const s = await trip();
    const item = (await s.robin.ok("POST", `${s.T}/items`, { title: "Boat to the island", day: "2027-07-11" })).items[0].id;
    const f = new FormData();
    for (const [k, v] of Object.entries({ item, person: s.ids.pat, title: "Seat 12A" })) f.append(k, v);
    f.append("file", new File([PNG], "a.png"));
    const [ticket] = (await s.robin.ok("POST", `${s.T}/tickets`, f)).tickets;
    const [pats, lees] = [await connect(s, s.pat), await connect(s, s.lee)];
    const read = async (c: typeof pats) => (await c.tool("get_trip", { trip_id: s.id })).data;
    expect((await read(pats)).days[1].plan[0].tickets).toEqual(["Seat 12A (for Pat)"]);
    expect(JSON.stringify(await read(pats))).not.toContain(ticket.id);
    expect(JSON.stringify([await read(lees), (await lees.tool("whats_changed", { trip_id: s.id, everything: true })).data])).not.toContain("Seat 12A");
  });

  it("saves what somebody wants at one stop, over what they said for everywhere", async () => {
    const s = await trip(), c = await connect(s, s.pat);
    await s.robin.ok("POST", `${s.T}/stops`, { name: "Gull Cove", firstDay: "2027-07-10", lastDay: "2027-07-12" });
    const set = (args: object) => c.tool("set_wants", { trip_id: s.id, ...args });
    expect((await set({ stop: "Gull Cove", stairs: "fine" })).text).toContain("everywhere first");
    await set({ around: "nature", neighbors: "far", stairs: "few", shower: "own" });
    expect((await set({ stop: "Gulls", stairs: "fine" })).text).toContain("The stops: Gull Cove");
    await set({ stop: "gull cove", stairs: "fine" });
    const me = async () => (await c.tool("get_trip", { trip_id: s.id })).data.people[1];
    expect(await me()).toMatchObject({ wantsInAHouse: { stairs: "few" }, wantsDifferentAtAStop: [{ stop: "Gull Cove", stairs: "fine" }] });
    await set({ shower: "fine" });
    expect((await me()).wantsDifferentAtAStop).toEqual([{ stop: "Gull Cove", stairs: "fine" }]);
    await set({ stop: "Gull Cove", stairs: "few" });
    expect((await me()).wantsDifferentAtAStop).toBeUndefined();
  });

  it("saves what somebody can spend, and tells only a planner who a place is too much for", async () => {
    const s = await trip({ rates: async () => ({ day: "2027-02-28", per: { USD: 1, CAD: 1.25 } }) }), [c, pats] = [await connect(s, s.robin), await connect(s, s.pat)];
    const set = (by: typeof c, args: object) => by.tool("set_wants", { trip_id: s.id, ...args }), pat = async (by = c) => (await by.tool("get_trip", { trip_id: s.id })).data.people[1];
    await s.robin.ok("POST", `${s.T}/stops`, { name: "Gull Cove", firstDay: "2027-07-10", lastDay: "2027-07-12" });
    await set(pats, { around: "nature", neighbors: "far", stairs: "few", shower: "own" });
    expect((await pats.tool("whats_left", { trip_id: s.id, today: "2027-03-01" })).data.waitingForYou).toMatchObject({ sayWhatYouCanSpendOnAPlace: true });
    // A planner can say this part for Pat, who said the rest, and the rest is still Pat's.
    await set(c, { person: "Pat", most_a_night: 100, currency: "CAD" });
    expect(await pat()).toMatchObject({ canSpendOnAPlace: { upToANight: 100, currency: "CAD" }, canSpendSaidBy: "Robin" });
    expect((await pat()).wantsInAHouse).toEqual({ around: "nature", neighbors: "far", stairs: "few", shower: "own", more: "" });
    // Changing the rest, or one stop, doesn't make it Pat's own.
    await set(pats, { stairs: "fine" });
    await set(pats, { stop: "Gull Cove", most_a_night: 150, currency: "CAD" });
    expect(await pat(pats)).toMatchObject({ canSpendSaidBy: "Robin", wantsDifferentAtAStop: [{ stop: "Gull Cove", canSpendOnAPlace: { upToANight: 150 } }] });
    await set(pats, { most_a_night: 120, currency: "CAD" });
    expect((await pat()).canSpendSaidBy).toBeUndefined();
    expect((await set(c, { person: "Pat", spend: "any" })).text).toContain("only Pat can change it");
    expect((await set(pats, { spend: "any", most_a_night: 5, currency: "CAD" })).text).toContain("not both");
    // In another currency it's about.
    const made = (await c.tool("save_house", { trip_id: s.id, title: "Cliff house", total: 2100, currency: "USD", check_in: "2027-07-13", check_out: "2027-07-17", shown: true })).data;
    expect(made.moreThanTheyCanSpend).toEqual([{ person: "Pat", theirPartANight: 175, currency: "USD", aboutInWhatTheySaidItIn: 219, theyCanSpend: { upToANight: 120, currency: "CAD", whatFor: "their own part" } }]);
    const read = async (by: typeof c) => (await by.tool("get_house", { trip_id: s.id, house_id: made.id })).data;
    expect((await read(c)).moreThanTheyCanSpend).toHaveLength(1);
    expect([(await read(pats)).moreThanTheyCanSpend, (await read(await connect(s, s.lee))).moreThanTheyCanSpend]).toEqual([undefined, undefined]);
    await set(pats, { spend: "private" });
    expect([(await pat()).canSpendOnAPlace, (await read(c)).moreThanTheyCanSpend]).toEqual(["would rather not say", undefined]);
  });

  it("adds up what the trip comes to, and leaves what people owe as it was paid", async () => {
    const s = await trip({ rates: async () => ({ day: "2027-02-28", per: { USD: 1, CAD: 1.5 } }) }), c = await connect(s, s.pat);
    await s.robin.ok("POST", `${s.T}/costs`, { title: "Dinner", cents: 9000, currency: "USD", paidBy: s.ids.robin, split: [s.ids.robin, s.ids.pat, s.ids.lee] });
    const costs = async (args = {}) => (await c.tool("get_lists_and_costs", { trip_id: s.id, ...args })).data;
    expect((await costs()).roughTotal).toMatchObject({ for: "Pat", currency: "USD", inAll: 30, forEveryone: 90 });
    const cad = await costs({ total_in: "CAD" });
    expect(cad.roughTotal).toMatchObject({ currency: "CAD", partSoFar: 45, forEveryone: 135, ratesFrom: "2027-02-28" });
    expect(cad.toBeEven.map((x: { currency: string }) => x.currency)).toEqual(["USD", "USD"]);
  });

  it("looks up a place only where that's set up", async () => {
    const s = await trip({ places: async () => [{ name: "Gull Bakery", named: true, address: "5 Main Street", whole: "Gull Bakery, 5 Main Street", town: "Gull Cove", lat: 45, lng: -63 }] }), c = await connect(s, s.pat);
    expect(JSON.parse((await c.tool("find_places", { trip_id: s.id, text: "gull bakery" })).text)).toEqual([{ name: "Gull Bakery", address: "Gull Bakery, 5 Main Street", town: "Gull Cove", mapSpot: { lat: 45, lng: -63 } }]);
  });
});

it("adds a pet, says where it can stay and takes a pet fee", async () => {
  const s = await trip(), c = await connect(s, s.robin), { pat, lee } = s.ids;
  const pet = (await c.tool("save_pet", { trip_id: s.id, name: "Biscuit", bringing: ["Pat", "Lee"], weight: { amount: 45, unit: "lb" }, good: true })).data.pet_id;
  expect((await c.tool("get_trip", { trip_id: s.id })).data.pets).toEqual([{ id: pet, name: "Biscuit", kind: "dog", bringing: ["Pat", "Lee"], weight: "45 pounds", saidToBeGood: true }]);
  const rabbit = (await c.tool("save_pet", { trip_id: s.id, name: "Clover", kind: "other", bringing: ["me"] })).data.pet_id;
  const h = (await c.tool("save_house", { trip_id: s.id, title: "Harbor cottage", shown: true, booked: true, currency: "USD", pet_fee: 75, pet_weight_limit: { amount: 60, unit: "lb" }, pet_rules: "One dog", pets_allowed: [{ pets: "dogs", allowed: "yes" }] })).data;
  expect(h.notKnownYet).toContain("Clover allowed");
  await c.tool("save_house", { trip_id: s.id, house_id: h.id, pets_allowed: [{ pets: "Clover", allowed: "no" }] });
  expect((await c.tool("get_house", { trip_id: s.id, house_id: h.id })).data).toMatchObject({ petsAllowed: { dogs: "yes", Clover: "no" }, petFee: 75, petWeightLimit: "60 pounds", petRules: "One dog", petsStayingThere: ["Biscuit", "Clover"] });
  expect((await c.tool("save_house", { trip_id: s.id, house_id: h.id, pets_allowed: [{ pets: "Rex", allowed: "no" }] })).text).toContain("No pet on this trip is called Rex");
  expect((await c.tool("whats_left", { trip_id: s.id, today: "2027-06-01" })).data.bookingsToCheck).toContain("Clover can't stay at Harbor cottage. Clover isn't allowed.");
  await c.tool("remove_pet", { trip_id: s.id, pet_id: rabbit });
  expect((await c.tool("get_lists_and_costs", { trip_id: s.id })).data.planned).toEqual([{ title: "Pet fee at Harbor cottage", amount: 75, currency: "USD", for: ["Pat", "Lee"], petFee: true, houseId: h.id }]);
  expect((await c.tool("add_cost", { trip_id: s.id, title: "Pet fee", amount: 75, currency: "USD", paid_by: "Pat", pet_fee: true })).error).toBe(true);
  await c.tool("add_cost", { trip_id: s.id, title: "Pet fee", amount: 75, currency: "USD", paid_by: "Pat", pet_fee: true, house_id: h.id });
  expect((await s.view(s.robin)).costs[0]).toMatchObject({ split: [pat, lee], petFee: true, stayId: h.id });
  const saved = await c.tool("save_plan_item", { trip_id: s.id, items: [{ title: "Whale boat", day: "2027-07-11", pets_can_come: [{ pet: "Biscuit", can: "no" }] }] });
  expect(saved.error).toBe(false);
  expect((await s.view(s.robin)).items[0].pets).toEqual({ [pet]: "no" });
});

it("plans a ride for anyone, says which apps are used there, and keeps the group's own taxis", async () => {
  const s = await trip(), c = await connect(s, s.pat), trip_id = s.id;
  await s.robin.ok("PATCH", s.T, { timeZone: "America/Halifax" });
  const added = await c.tool("save_ride", { trip_id, with: "uber", to: "the airport", address: "Toronto (YYZ)", day: "2027-07-10", picks_up_at: "07:45", who: ["me", "Lee"] });
  expect(added.data).toMatchObject({ kind: "taxi", title: "Uber to the airport", rideWith: "Uber", at: "07:45", stillToBook: true, saidTheyreIn: ["Pat", "Lee"] });
  expect((await c.tool("save_ride", { trip_id, ride_id: added.data.id, booked: true })).data.stillToBook).toBeUndefined();
  const { text, error } = await c.tool("save_plan_item", { trip_id, items: [{ item_id: added.data.id, title: "A ride" }] });
  expect([error, text]).toEqual([true, expect.stringContaining("save_ride")]);
  const { taxi_id } = (await c.tool("save_taxi", { trip_id, name: "Cove Taxi", phone: "902-555-0142" })).data;
  expect((await c.tool("get_trip", { trip_id })).data.taxisAndRideshares).toEqual({ checked: expect.any(String), byPlace: [{ in: "Canada", apps: ["Uber", "Lyft"] }], addedByTheGroup: [{ id: taxi_id, name: "Cove Taxi", phone: "902-555-0142", addedBy: "Pat" }] });
  expect((await (await connect(s, s.lee)).tool("remove_taxi", { trip_id, taxi_id })).error).toBe(true);
  expect((await c.tool("remove_taxi", { trip_id, taxi_id })).error).toBe(false);
  // Somebody else's ride is theirs.
  const theirs = (await (await connect(s, s.robin)).tool("save_ride", { trip_id, with: "Taxi", to: "the pier", day: "2027-07-11" })).data;
  expect(theirs.saidTheyreIn).toEqual(["Robin"]);
  expect((await c.tool("save_ride", { trip_id, ride_id: theirs.id, booked: true })).error).toBe(true);
  expect((await c.tool("remove_plan_item", { trip_id, item_id: theirs.id })).error).toBe(true);
});

it("says what tomorrow needs, and gives only a planner the message for the group", async () => {
  const s = await trip(), [pat, robin] = [await connect(s, s.pat), await connect(s, s.robin)], ask = { trip_id: s.id, today: "2027-07-09" };
  await s.house({ title: "Harbor cottage", address: "12 Harbor Road", checkIn: "2027-07-10", checkOut: "2027-07-12", booked: true, shown: true, doorCode: "4471" });
  await s.robin.ok("POST", `${s.T}/items`, { kind: "flight", title: "Fly out", day: "2027-07-10", at: "10:40", from: "Toronto (YYZ)", to: "Halifax (YHZ)", confirmation: "QX7R2P" });
  await s.pat.ok("POST", `${s.T}/packing`, { title: "Rain jacket", mine: true, buy: false });
  const { data } = await pat.tool("tomorrow", ask);
  expect(data).toMatchObject({ day: "2027-07-10", first: { what: "Be at the airport by 8:40 AM" }, sleepingAt: "Harbor cottage", stillToPack: ["Rain jacket"], notKnownYet: ["When you can check in"] });
  expect(data.messageForTheGroup).toBeUndefined();
  const { messageForTheGroup } = (await robin.tool("tomorrow", ask)).data;
  expect(messageForTheGroup).toContain("Everyone: be at the airport in Toronto by 8:40 AM.");
  expect(messageForTheGroup).not.toMatch(/4471|QX7R2P/);
  // Any day of the trip can be asked about, and none that isn't.
  expect((await pat.tool("tomorrow", { ...ask, today: "2027-07-10" })).data).toMatchObject({ day: "2027-07-11", sleepingAt: "Harbor cottage" });
  expect((await pat.tool("tomorrow", { ...ask, today: "2027-07-08" })).error).toBe(true);
});
it("writes what the app would send, with how to get in only when it's asked for", async () => {
  const s = await trip(), pat = await connect(s, s.pat), ask = (what: string, more: object = {}) => pat.tool("message_to_send", { trip_id: s.id, what, today: "2027-07-10", ...more });
  await s.house({ title: "Harbor cottage", address: "12 Harbor Road", checkIn: "2027-07-10", checkOut: "2027-07-12", checkInFrom: "16:00", booked: true, doorCode: "4471", confirmation: "HM-20418" });
  const { items } = await s.robin.ok("POST", `${s.T}/items`, { title: "Boat tour", day: "2027-07-11", at: "09:00", place: "The pier", confirmation: "GC2291" });
  expect((await ask("day", { day: "2027-07-11" })).data.message).toBe("Sunday, July 11\n\n9:00 AM: Boat tour\nThe pier\n\nThat night: Harbor cottage\n12 Harbor Road");
  const tonight = "Tonight: Harbor cottage\n\nAddress: 12 Harbor Road\nCheck in from: 4:00 PM";
  expect((await ask("tonights_address")).data.message).toBe(tonight);
  expect((await ask("tonights_address", { how_to_get_in: true })).data.message).toBe(`${tonight}\nDoor or lockbox code: 4471`);
  expect((await ask("one_thing", { item_id: items[0].id })).data.message).toBe("Boat tour\nSunday, July 11\n\nStarts: 9:00 AM\nPlace: The pier");
  // Nothing to write is said, never an empty text.
  for (const [what, more] of [["who_owes_whom", {}], ["one_thing", {}], ["day", {}], ["day", { day: "2027-07-09" }], ["tonights_address", { today: "2027-07-20" }]] as const) expect([what, (await ask(what, more)).error]).toEqual([what, true]);
});
it("turns someone's own daily email off, and nobody else's", async () => {
  const s = await trip(), [lee, robin] = [await connect(s, s.lee), await connect(s, s.robin)], daily = async () => (await s.view(s.lee)).daily;
  expect(await daily()).toBe(true);
  expect((await lee.tool("change_person", { trip_id: s.id, person: "me", email_me_when_needed: false })).error).toBeFalsy();
  expect(await daily()).toBe(false);
  expect((await robin.tool("change_person", { trip_id: s.id, person: "Lee", email_me_when_needed: true })).error).toBe(true);
  expect(await daily()).toBe(false);
});

it("saves a place's phone number, and is never given a person's", async () => {
  const s = await trip(), c = await connect(s, s.robin), pats = await connect(s, s.pat), trip_id = s.id;
  const saved = await c.tool("save_house", { trip_id, title: "Harbor hotel", booked: true, shown: true, phone: "+1 902-555-0118" });
  expect(saved.error).toBe(false);
  expect((await c.tool("save_plan_item", { trip_id, items: [{ kind: "eat", title: "Dinner at the pier", day: "2027-07-11", phone: "902-555-0167" }] })).error).toBe(false);
  const v = await s.view(s.robin), house_id = v.stays[0].id;
  expect([v.stays[0].phone, v.items[0].phone]).toEqual(["+1 902-555-0118", "902-555-0167"]);
  expect((await c.tool("get_house", { trip_id, house_id })).data.phone).toBe("+1 902-555-0118");
  expect((await c.tool("get_trip", { trip_id })).text).toContain("902-555-0167");
  expect((await c.tool("save_house", { trip_id, house_id, phone: "ask Sal" })).text).toContain("only have numbers");
  // Everyone has one, Pat's put in by Robin, which Pat is told and Claude can say.
  for (const [b, who, phone] of [[s.robin, s.ids.robin, "902-555-0901"], [s.robin, s.ids.pat, "902-555-0902"], [s.lee, s.ids.lee, "902-555-0903"]] as const) await b.ok("PATCH", `${s.T}/people/${who}`, { phone });
  await c.tool("add_comment", { trip_id, house_id, text: "Nice porch" });
  const answers = [];
  for (const one of [c, pats]) for (const [name, args] of [["get_trips", {}], ["get_trip", { trip_id }], ["get_house", { trip_id, house_id }], ["whats_left", { trip_id, today: "2027-06-01" }], ["tomorrow", { trip_id, today: "2027-07-10" }], ["whats_changed", { trip_id, everything: true }], ["get_lists_and_costs", { trip_id }], ["get_sent_in", { trip_id }]] as const) {
    const { text, error } = await one.tool(name, args);
    // What's sent in is only for whoever set that up.
    expect([name, error]).toEqual([name, name === "get_sent_in" && error]);
    answers.push(`${name}: ${text}`);
  }
  for (const said of answers) expect(said).not.toContain("555-09");
  expect(answers.filter((a) => a.startsWith("whats_changed")).map((a) => a.includes("Robin added your phone number"))).toEqual([false, true]);
});

describe("moving dates and leaving home, through Claude", () => {
  it("moves the plan only when it's told to", async () => {
    const s = await trip(), c = await connect(s, s.robin);
    const day = async () => (await s.view(s.robin)).items[0]!.day;
    await s.robin.ok("POST", `${s.T}/items`, { kind: "do", title: "Kayaks", day: "2027-07-11" });
    await c.tool("change_trip", { trip_id: s.id, starts_on: "2027-07-11", ends_on: "2027-07-18" });
    expect(await day()).toBe("2027-07-11");
    await c.tool("change_trip", { trip_id: s.id, starts_on: "2027-07-21", ends_on: "2027-07-28", move_plan: true });
    expect(await day()).toBe("2027-07-21");
  });
  it("is never told where somebody sets out from, their own included", async () => {
    const s = await trip({ maps: { find: async () => ({ lat: 43.45, lng: -79.68, zone: "America/Toronto" }), zone: async () => "America/Toronto", drive: async () => 43 } }), c = await connect(s, s.robin);
    await s.robin.ok("POST", `${s.T}/items`, { kind: "flight", title: "Fly out", day: "2027-07-10", at: "10:40", from: "Toronto (YYZ)", to: "Halifax (YHZ)" });
    await s.robin.ok("PATCH", `${s.T}/people/${s.ids.robin}`, { home: "12 Maple Lane, Oakville" });
    for (let n = 0; n < 10 && (await s.view(s.robin)).looking; n++) await new Promise((r) => setTimeout(r, 0));
    expect((await s.view(s.robin)).leaves).toHaveLength(1);
    for (const [name, more] of [["get_trip", {}], ["whats_left", { today: "2027-07-09" }], ["tomorrow", { today: "2027-07-09" }]] as const) { const { text, error } = await c.tool(name, { trip_id: s.id, ...more }); expect([name, error, /Maple|7:45|07:45/.test(text)]).toEqual([name, false, false]); }
  });
});
