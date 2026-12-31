import type { Context, Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { DB } from "./db.ts";
import { OAuthError, checkAuthorize, checkClient, exchange, registerClient, keyForAccessToken } from "./oauth.ts";
import { type Asks, mcpServer } from "./mcp.ts";
import type { Mail } from "./mail.ts";
import { APP_NAME } from "../../shared/app.ts";

/**
 * The public side of connecting Claude: OAuth's discovery documents, client registration, the authorize and token endpoints, and the MCP
 * endpoint itself. None of it uses the cookie. The other half ("Allow", and the list of connections) is under /api in app.ts, behind the
 * same checks as the rest.
 */
export function mountConnect(app: Hono, db: DB, opts: { https: boolean; now: () => Date; /** Where the app is, for a link in an email. */ url: string; mail: (m: Mail) => void } & Asks) {
  const { now, url, mail } = opts;
  // It calls itself by the address it was reached at, so putting it online needs no setting for this.
  const urlOf = (c: Context) => `${opts.https ? "https" : "http"}://${c.req.header("X-Forwarded-Host") ?? c.req.header("Host") ?? new URL(c.req.url).host}`;

  // Claude connects from its own servers, but a browser-based client (the MCP Inspector) needs these.
  const open = cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["Authorization", "Content-Type", "Mcp-Protocol-Version", "Mcp-Session-Id", "Last-Event-ID"], exposeHeaders: ["WWW-Authenticate", "Mcp-Session-Id"] });
  for (const path of ["/.well-known/*", "/oauth/register", "/oauth/token", "/mcp"]) app.use(path, open);
  const small = bodyLimit({ maxSize: 1_000_000, onError: (c) => c.json({ error: "invalid_request", error_description: "Request too large." }, 413) });
  for (const path of ["/oauth/token", "/mcp"]) app.use(path, small);
  // A registration is a name and a few addresses.
  app.use("/oauth/register", bodyLimit({ maxSize: 20_000, onError: (c) => c.json({ error: "invalid_client_metadata", error_description: "Request too large." }, 413) }));

  const oauthError = (e: unknown) => {
    if (e instanceof OAuthError) return new Response(JSON.stringify({ error: e.code, error_description: e.message }), { status: e.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    throw e;
  };

  const protectedResource = (c: Context) => c.json({ resource: `${urlOf(c)}/mcp`, authorization_servers: [urlOf(c)], scopes_supported: ["trips"], bearer_methods_supported: ["header"], resource_name: APP_NAME });
  app.get("/.well-known/oauth-protected-resource", protectedResource);
  app.get("/.well-known/oauth-protected-resource/mcp", protectedResource);
  app.get("/.well-known/oauth-authorization-server", (c) => {
    const apiUrl = urlOf(c);
    return c.json({
      issuer: apiUrl,
      authorization_endpoint: `${apiUrl}/oauth/authorize`,
      token_endpoint: `${apiUrl}/oauth/token`,
      registration_endpoint: `${apiUrl}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["trips"],
    });
  });

  app.post("/oauth/register", async (c) => {
    try {
      const body = await c.req.json().catch(() => ({}));
      return c.json(registerClient(db, body && typeof body === "object" ? body : {}, now()), 201);
    } catch (e) {
      return oauthError(e);
    }
  });

  // The person is sent on to the Connect page, which asks them.
  app.get("/oauth/authorize", (c) => {
    const q = c.req.query();
    try {
      checkClient(db, q);
    } catch (e) {
      if (e instanceof OAuthError) return c.text(`Couldn't connect to ${APP_NAME}. ${e.message}`, 400);
      throw e;
    }
    try {
      checkAuthorize(db, q);
    } catch (e) {
      // The client and its address are good, so it hears about anything else itself.
      if (e instanceof OAuthError) {
        const u = new URL(q.redirect_uri);
        u.searchParams.set("error", e.code);
        u.searchParams.set("error_description", e.message);
        if (q.state) u.searchParams.set("state", q.state);
        return c.redirect(u.toString());
      }
      throw e;
    }
    return c.redirect(`/#/connect?${new URLSearchParams(q).toString()}`);
  });

  app.post("/oauth/token", async (c) => {
    try {
      const type = c.req.header("Content-Type") ?? "";
      const form = type.includes("application/json") ? await c.req.json().catch(() => ({})) : await c.req.parseBody();
      return c.json(exchange(db, form as Record<string, unknown>, now()), 200, { "Cache-Control": "no-store" });
    } catch (e) {
      return oauthError(e);
    }
  });

  // One request at a time, no sessions: each POST gets a server for whoever its token belongs to.
  app.all("/mcp", async (c) => {
    const token = /^Bearer\s+(\S+)$/i.exec(c.req.header("Authorization") ?? "")?.[1];
    const key = token ? keyForAccessToken(db, token, now(), "mcp") : undefined;
    if (!key) {
      return c.json({ error: "invalid_token", error_description: `Connect ${APP_NAME} again.` }, 401, { "WWW-Authenticate": `Bearer resource_metadata="${urlOf(c)}/.well-known/oauth-protected-resource/mcp"` });
    }
    if (c.req.method !== "POST") return c.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null }, 405, { Allow: "POST" });
    const server = mcpServer(db, key, () => now().toISOString(), { url, mail, rates: opts.rates, places: opts.places, look: opts.look, pushed: opts.pushed });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw);
  });
}
