import { afterEach, expect, it, vi } from "vitest";
import { getRequestListener } from "@hono/node-server";
import { resend, signInMail } from "../src/mail.ts";

// Starting the server swaps the global Response for one of its own, and fetch's answers aren't instances of that. It broke every email once.
getRequestListener(() => new Response());
const real = fetch;
const mail = signInMail("robin@example.com", "123456", "https://trips.example.com/#/in/abc", 15);
/** The answers Resend gives, one after another, through the real fetch. */
const answering = (...answers: (number | "down")[]) => {
  const asked: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (_: string, init: { headers: Record<string, string>; body: string }) => {
    asked.push({ headers: init.headers, body: JSON.parse(init.body) });
    const next = answers.shift()!;
    if (next === "down") throw new TypeError("fetch failed");
    const res = await real(`data:application/json,{"message":"no"}`);
    return next === 200 ? res : new Proxy(res, { get: (r, k) => { if (k === "ok") return false; if (k === "status") return next; const v = Reflect.get(r, k, r); return typeof v === "function" ? v.bind(r) : v; } });
  });
  return asked;
};
afterEach(() => vi.unstubAllGlobals());
const send = () => resend("re_test", "Trips <trips@example.com>")(mail);

it("sends once when Resend takes it", async () => {
  const asked = answering(200);
  await send();
  expect(asked).toHaveLength(1);
  expect(asked[0].body).toMatchObject({ from: "Trips <trips@example.com>", to: ["robin@example.com"], subject: mail.subject });
});
it("says why when Resend refuses, and doesn't ask again", async () => {
  const asked = answering(403);
  await expect(send()).rejects.toThrow('Resend answered 403: {"message":"no"}');
  expect(asked).toHaveLength(1);
});
it("tries again as the same email when Resend is down or can't be reached", async () => {
  const asked = answering(500, "down", 200);
  await send();
  expect(new Set(asked.map((a) => a.headers["Idempotency-Key"])).size).toBe(1);
  expect(asked).toHaveLength(3);
});
it("gives up after three tries", async () => {
  answering("down", "down", "down");
  await expect(send()).rejects.toThrow("Couldn't reach Resend: fetch failed");
});
