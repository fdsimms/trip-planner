import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";
import { APP_NAME } from "../../shared/app.ts";

const env = process.env;
const path = env.DATABASE_PATH ?? "./data/trips.db";
mkdirSync(dirname(path), { recursive: true });
const online = !!env.FLY_APP_NAME;
if (online && !env.START_CODE) throw new Error("Set START_CODE first, or anyone could start trips here: fly secrets set START_CODE=...");

const app = createApp(openDb(path), { startCode: env.START_CODE ?? "", secureCookies: online, now: () => new Date() });
app.use("*", async (c, next) => {
  await next();
  // The page itself is checked each time, so a new version arrives. Its files have a hash in their names.
  c.header("Cache-Control", c.req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
});
app.use("*", serveStatic({ root: "./dist" }));

const port = Number(env.PORT ?? 8787);
const server = serve({ fetch: app.fetch, port }, () => console.log(`${APP_NAME} is on http://localhost:${port}`));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => server.close(() => process.exit(0)));
