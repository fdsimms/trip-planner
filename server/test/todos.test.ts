import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { HOST, trip } from "./helpers.ts";

/** dundundun, let in from a browser, as oauth.ts lets any app in. */
async function connect(s: Awaited<ReturnType<typeof trip>>, b = s.robin) {
  const verifier = "v".repeat(50);
  const reg = (await (await s.app.request(`${HOST}/oauth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "dundundun", redirect_uris: ["dundundun://wanderment"] }) })).json()) as { client_id: string };
  const query = { client_id: reg.client_id, redirect_uri: "dundundun://wanderment", response_type: "code", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" };
  const { redirect } = await b.ok("POST", "/connect/answer", { query, allow: true });
  const form = new URLSearchParams({ grant_type: "authorization_code", code: new URL(redirect).searchParams.get("code")!, code_verifier: verifier, client_id: reg.client_id, redirect_uri: query.redirect_uri });
  const tokens = (await (await s.app.request(`${HOST}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() })).json()) as { access_token: string };
  const mcp = await s.app.request(`${HOST}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${tokens.access_token}`, "Content-Type": "application/json" }, body: "{}" });
  expect(mcp.status).toBe(401);
  return async (method: string, path: string, body?: unknown) => {
    const res = await s.app.request(`${HOST}/api/connected${path}`, { method, headers: { Authorization: `Bearer ${tokens.access_token}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: (await res.json()) as any };
  };
}

it("gives a planner their bookings, and marks one booked when it's checked off", async () => {
  const s = await trip();
  await s.robin.ok("POST", `${s.T}/items`, { title: "Raft house", day: "2027-07-12", book: true, bookBy: "2027-05-01" });
  const app = await connect(s);
  expect((await app("GET", "/trips")).json.trips.map((t: any) => t.id)).toEqual([s.id]);
  const got = (await app("POST", `/trips/${s.id}`, { today: "2027-03-01", keys: [] })).json;
  const book = got.tasks.find((t: any) => t.key.startsWith("book:"));
  expect(book).toMatchObject({ title: "Book: Raft house", due: "2027-05-01", canCheck: true });
  const links = [{ key: book.key, ref: "task-1" }];
  expect((await app("PUT", `/trips/${s.id}`, { rev: got.rev, project: "p1", todos: [], links, booked: [{ key: book.key, done: true }] })).status).toBe(200);
  const after = (await app("POST", `/trips/${s.id}`, { today: "2027-03-01", keys: [book.key] })).json;
  expect(after.settled[book.key]).toBe("done");
  expect((await s.view(s.robin)).items[0].book).toBe(false);
});

it("gives anyone their jobs and what they're booking, and marks them done when they're checked off", async () => {
  const s = await trip();
  const { jobs } = await s.robin.ok("POST", `${s.T}/jobs`, { title: "Ask about parking", who: s.ids.pat, day: "2027-06-01" });
  const { items } = await s.robin.ok("POST", `${s.T}/items`, { title: "Ferry", book: true });
  await s.robin.ok("PUT", `${s.T}/items/${items[0].id}/booker`, { person: s.ids.pat });
  const app = await connect(s, s.pat), keys = [`job:${jobs[0].id}`, `book:${items[0].id}`];
  s.clock.now = new Date(s.clock.now.getTime() + 60_000);
  const got = (await app("POST", `/trips/${s.id}`, { today: "2027-03-01", keys: [] })).json;
  expect(got.tasks.filter((t: any) => keys.includes(t.key)).map((t: any) => [t.title, t.due, t.canCheck])).toEqual([["Ask about parking", "2027-06-01", true], ["Book: Ferry", null, true]]);
  expect((await app("PUT", `/trips/${s.id}`, { rev: got.rev, project: "p1", todos: [], links: keys.map((key, n) => ({ key, ref: `task-${n}` })), booked: keys.map((key) => ({ key, done: true })) })).status).toBe(200);
  expect((await app("POST", `/trips/${s.id}`, { today: "2027-03-01", keys })).json.settled).toEqual({ [keys[0]]: "done", [keys[1]]: "done" });
  const v = await s.view(s.robin);
  expect([v.jobs![0].done, v.items[0].book, v.changes!.map((c) => c.what)]).toEqual([true, false, expect.arrayContaining(["job", "booking"])]);
  // Somebody else's isn't theirs to check off, whatever their app says.
  const other = (await s.robin.ok("POST", `${s.T}/jobs`, { title: "Get ice", who: s.ids.lee })).jobs[1].id, again = (await app("POST", `/trips/${s.id}`, { today: "2027-03-01", keys: [] })).json;
  await app("PUT", `/trips/${s.id}`, { rev: again.rev, project: "p1", todos: [], links: [], booked: [{ key: `job:${other}`, done: true }] });
  expect((await s.view(s.robin)).jobs![1].done).toBe(false);
});

it("keeps someone's to-dos and task links to them, planners included", async () => {
  const s = await trip();
  await s.pat.ok("POST", `${s.T}/todos`, { title: "Get a passport" });
  expect((await s.view(s.pat)).mine!.todos.map((t) => t.title)).toEqual(["Get a passport"]);
  for (const b of [s.robin, s.lee]) expect(JSON.stringify(await s.view(b))).not.toContain("Get a passport");
  const todo = (await s.view(s.pat)).mine!.todos[0].id;
  expect((await s.robin.call("PATCH", `${s.T}/todos/${todo}`, { done: true })).status).toBe(404);
  expect((await s.robin.call("DELETE", `${s.T}/todos/${todo}`)).status).toBe(404);
});

it("doesn't write over a check-off made here while the app was working", async () => {
  const s = await trip();
  await s.robin.ok("POST", `${s.T}/todos`, { title: "Pack" });
  const app = await connect(s);
  const got = (await app("POST", `/trips/${s.id}`, { today: "2027-03-01" })).json;
  await s.robin.ok("PATCH", `${s.T}/todos/${got.todos[0].id}`, { done: true });
  const put = await app("PUT", `/trips/${s.id}`, { rev: got.rev, project: "p1", todos: [{ id: got.todos[0].id, ref: "t1", title: "Pack", done: false }], links: [] });
  expect(put.status).toBe(409);
  expect((await s.view(s.robin)).mine!.todos[0].done).toBe(true);
});

it("takes no bookings from someone who isn't planning, and nothing without a token", async () => {
  const s = await trip();
  await s.robin.ok("POST", `${s.T}/items`, { title: "Raft house", book: true });
  const item = (await s.view(s.robin)).items[0].id;
  const app = await connect(s, s.pat);
  const got = (await app("POST", `/trips/${s.id}`, { today: "2027-03-01" })).json;
  expect(got.tasks.filter((t: any) => t.key.startsWith("book:"))).toEqual([]);
  await app("PUT", `/trips/${s.id}`, { rev: got.rev, project: "p1", todos: [], links: [], booked: [{ key: `book:${item}`, done: true }] });
  expect((await s.view(s.robin)).items[0].book).toBe(true);
  expect((await s.robin.call("GET", "/connected/trips")).status).toBe(401);
});

it("sees a trip started after connecting, when the browser that allowed it was signed in", async () => {
  const s = await trip();
  const email = "robin@example.com";
  await s.robin.ok("POST", "/sign-in", { email, trip: s.id });
  await s.robin.ok("POST", "/sign-in/code", { email, code: s.codeFor(email) });
  const app = await connect(s);
  const { id } = await s.robin.ok("POST", "/trips", { title: "The lake", name: "Robin", others: [] });
  expect((await app("GET", "/trips")).json.trips.map((t: any) => t.id)).toContain(id);
});
