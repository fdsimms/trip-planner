import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";
import { emailOf } from "./accounts.ts";
import { type Mail, resend } from "./mail.ts";
import { APP_NAME } from "../../shared/app.ts";
import { resendInbox } from "./resendInbox.ts";
import { claudeReader } from "./reader.ts";
import { geoapify, geoapifyNumber } from "./places.ts";
import { geoapifyMaps, looker } from "./drives.ts";
import { frankfurter } from "./lookups.ts";
import { Apple } from "./apple.ts";
import { ownKeys, pushSender } from "./push.ts";
import { teller } from "./notify.ts";

const env = process.env;
const path = env.DATABASE_PATH ?? "./data/trips.db";
mkdirSync(dirname(path), { recursive: true });
const online = !!env.FLY_APP_NAME;
const starters = (env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean).map(emailOf);
const missing = online ? ["ADMIN_EMAILS", "RESEND_API_KEY", "MAIL_FROM", "WEB_URL"].filter((k) => !env[k]) : [];
if (missing.length) throw new Error(`Set ${missing.join(" and ")} first. Without them anyone could start trips here, or nobody could sign in. README.md, "Putting it online", has the commands.`);
// Without a key, an email is printed here instead of sent.
const send = env.RESEND_API_KEY ? resend(env.RESEND_API_KEY, env.MAIL_FROM ?? "") : async (m: Mail) => console.log(`\nEmail to ${m.to}: ${m.subject}\n${m.text}\n`);

// Sending things in by email takes all three. Reading them also takes a Claude key: without it they wait to be read by hand.
const inbox = env.INBOUND_DOMAIN && env.RESEND_WEBHOOK_SECRET && env.RESEND_READ_KEY
  ? { domain: env.INBOUND_DOMAIN, secret: env.RESEND_WEBHOOK_SECRET, fetch: resendInbox(env.RESEND_READ_KEY), read: env.ANTHROPIC_API_KEY ? claudeReader(env.ANTHROPIC_API_KEY) : undefined }
  : undefined;
const db = openDb(path), url = env.WEB_URL ?? "http://localhost:5173", now = () => new Date();
// Notifications in browsers need nothing set up. The iPhone app's take a key from an Apple developer account (README.md, "Notifications").
const apple = env.APPLE_KEY && env.APPLE_KEY_ID ? new Apple(env.APPLE_KEY, env.APPLE_KEY_ID) : undefined;
// Apple doesn't take any from a site that isn't https, which only one on a computer of your own isn't.
const push = pushSender(ownKeys(db), url.startsWith("https:") ? url : "mailto:nobody@example.com", apple);
const maps = env.GEOAPIFY_KEY ? geoapifyMaps(env.GEOAPIFY_KEY) : undefined;
const app = createApp(db, { starters, url, send, secureCookies: online, now, inbox, places: env.GEOAPIFY_KEY ? geoapify(env.GEOAPIFY_KEY) : undefined, numbers: env.GEOAPIFY_KEY ? geoapifyNumber(env.GEOAPIFY_KEY) : undefined, maps, rates: frankfurter, push });
app.use("*", async (c, next) => {
  await next();
  // The page itself is checked each time, so a new version arrives. Its files have a hash in their names.
  c.header("Cache-Control", c.req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
});
app.use("*", serveStatic({ root: "./dist" }));

const port = Number(env.PORT ?? 8787);
const server = serve({ fetch: app.fetch, port }, () => console.log(`${APP_NAME} is on http://localhost:${port}`));
// What needs telling is looked at every minute, which is why this has to be awake when nobody has it open (fly.toml).
const tell = teller(db, { push, send, url, now, look: looker(db, maps, now).look });
const tick = () => void tell().catch((e) => console.error(e));
tick();
setInterval(tick, 60_000);
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => server.close(() => process.exit(0)));
