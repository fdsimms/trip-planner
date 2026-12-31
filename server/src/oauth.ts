import { createHash, randomBytes } from "node:crypto";
import { type DB, newId, tx } from "./db.ts";
import type { Connection } from "../../shared/types.ts";
import { APP_NAME } from "../../shared/app.ts";

/**
 * OAuth 2.1 for the MCP endpoint (mcp.ts), so Claude can use a trip as the person who let it in. The same as Wishy's, except for who
 * that is: a connection is one more device that has opened someone's link, or signed in with their email.
 *
 * - A client (Claude) registers itself (RFC 7591) with where to send people back to. Only public clients: no secret, and every code
 *   needs PKCE (S256).
 * - /oauth/authorize checks the request and sends the person to the Connect page. "Allow" there gives the app a key of its own, with
 *   the places this browser has on its trips (`issueCode`), and a one-time code. From a browser that's signed in, it also gets
 *   the trips that person joins later.
 * - The client trades the code for an access token and a refresh token (`exchange`). Each refresh token works once.
 * - The key is a row in `devices` or `sessions` (or both), so replacing their link and taking someone off the trip cut an app off like any other device. It starts
 *   with "app:", which no hash of a cookie does, so knowing one lets nobody in. Codes and tokens are only kept as hashes.
 */

export const ACCESS_SECONDS = 60 * 60;
const DUNDUNDUN_REDIRECT = "dundundun://wanderment";
export const REFRESH_DAYS = 180;
const CODE_MS = 5 * 60_000;
const MAX_REDIRECTS = 5;
/** How many clients nobody has allowed yet are kept at once. A few are normal: connecting registers one first, then asks the person. */
export const MAX_WAITING = 500;
/** A client nobody has let in, and that isn't about to be: no grant, and no code waiting to be traded for one. */
const WAITING = `NOT EXISTS (SELECT 1 FROM oauth_grants WHERE client_id = oauth_clients.id) AND NOT EXISTS (SELECT 1 FROM oauth_codes WHERE client_id = oauth_clients.id)`;

/** An OAuth error, in the RFC's terms: `code` is its `error`, the message its `error_description`. */
export class OAuthError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const iso = (d: Date) => d.toISOString();

/** Somewhere a client can be sent back to: https anywhere, or http only on this computer (for a desktop app). */
function redirectOk(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 500) return false;
  // The one address that isn't a web page: back into the dundundun app. PKCE keeps the code useless to any other app.
  if (raw === DUNDUNDUN_REDIRECT) return true;
  try {
    const u = new URL(raw);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

/** Keeps the clients nobody has allowed to MAX_WAITING. The oldest go first, but not in their first hour, when someone may be about to allow them. */
function makeRoom(db: DB, now: Date) {
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM oauth_clients WHERE ${WAITING}`).get() as { n: number };
  if (n < MAX_WAITING) return;
  const { changes } = db
    .prepare(`DELETE FROM oauth_clients WHERE id IN (SELECT id FROM oauth_clients WHERE created_at <= ? AND ${WAITING} ORDER BY created_at, rowid LIMIT ?)`)
    .run(iso(new Date(now.getTime() - 3600_000)), n - MAX_WAITING + 1);
  if (n - Number(changes) >= MAX_WAITING) throw new OAuthError("temporarily_unavailable", `Too many apps are waiting to be connected to ${APP_NAME}. Wait an hour, then connect again.`, 429);
}

export function registerClient(db: DB, body: Record<string, unknown>, now: Date) {
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > MAX_REDIRECTS || !uris.every(redirectOk)) {
    throw new OAuthError("invalid_redirect_uri", "redirect_uris must be 1 to 5 https addresses (or http on localhost).");
  }
  const method = body.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") throw new OAuthError("invalid_client_metadata", "Only public clients are supported: token_endpoint_auth_method must be \"none\".");
  const name = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : "An app";
  const id = newId();
  sweepOAuth(db, now);
  makeRoom(db, now);
  db.prepare("INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)").run(id, name, JSON.stringify(uris), iso(now));
  return {
    client_id: id,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    client_name: name,
    redirect_uris: uris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  };
}

function client(db: DB, clientId: unknown) {
  const row = db.prepare("SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?").get(String(clientId ?? "")) as { id: string; name: string; redirect_uris: string } | undefined;
  if (!row) throw new OAuthError("invalid_client", `This app isn't registered with ${APP_NAME}. Try connecting again from the app.`);
  return { id: row.id, name: row.name, redirectUris: JSON.parse(row.redirect_uris) as string[] };
}

export interface AuthorizeRequest {
  clientId: string;
  clientName: string;
  redirectUri: string;
  challenge: string;
  state: string;
}

/** The client and where it asked to send the person back to, when both are good. Until they are, nothing can be sent back. */
export function checkClient(db: DB, q: Record<string, unknown>) {
  const c = client(db, q.client_id);
  const redirectUri = String(q.redirect_uri ?? "");
  if (!c.redirectUris.includes(redirectUri)) throw new OAuthError("invalid_request", "This app asked to send you somewhere it didn't register. Try connecting again from the app.");
  return { c, redirectUri };
}

/**
 * Checks an authorization request. A bad client or redirect address throws (the person is shown the
 * error, never sent anywhere); everything after that can be reported back to the client.
 */
export function checkAuthorize(db: DB, q: Record<string, unknown>): AuthorizeRequest {
  const { c, redirectUri } = checkClient(db, q);
  if (q.response_type !== "code") throw new OAuthError("unsupported_response_type", "Only response_type=code is supported.");
  const challenge = String(q.code_challenge ?? "");
  if (q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw new OAuthError("invalid_request", "A PKCE code_challenge with method S256 is required.");
  return { clientId: c.id, clientName: c.name, redirectUri, challenge, state: typeof q.state === "string" ? q.state : "" };
}

const withParams = (uri: string, params: Record<string, string>) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
};

/** "Allow": a key of its own with this browser's places on `trips`, and a one-time code, as the address to send the person back to. */
export function issueCode(db: DB, keyHash: string, req: AuthorizeRequest, now: Date): string {
  const code = secret();
  const appKey = `app:${secret()}`;
  tx(db, () => {
    db.prepare("INSERT INTO devices (key_hash, trip_id, person_id) SELECT ?, trip_id, person_id FROM devices WHERE key_hash = ?").run(appKey, keyHash);
    db.prepare("INSERT INTO sessions (key_hash, account_id, created_at) SELECT ?, account_id, ? FROM sessions WHERE key_hash = ?").run(appKey, iso(now), keyHash);
    db.prepare("INSERT INTO oauth_codes (code_hash, client_id, key_hash, redirect_uri, challenge, expires_at) VALUES (?, ?, ?, ?, ?, ?)").run(sha256(code), req.clientId, appKey, req.redirectUri, req.challenge, iso(new Date(now.getTime() + CODE_MS)));
  });
  return withParams(req.redirectUri, { code, state: req.state });
}

/** "Cancel": back to the client, which hears that the person said no. */
export const denyRedirect = (req: AuthorizeRequest) => withParams(req.redirectUri, { error: "access_denied", state: req.state });

function tokensFor(db: DB, grantId: string, now: Date) {
  const access = secret();
  const refresh = secret();
  const add = db.prepare("INSERT INTO oauth_tokens (token_hash, grant_id, kind, expires_at) VALUES (?, ?, ?, ?)");
  add.run(sha256(access), grantId, "access", iso(new Date(now.getTime() + ACCESS_SECONDS * 1000)));
  add.run(sha256(refresh), grantId, "refresh", iso(new Date(now.getTime() + REFRESH_DAYS * 86400_000)));
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: "trips" };
}

/** The token endpoint: a code (with its PKCE verifier) or a refresh token, for new tokens. */
export function exchange(db: DB, form: Record<string, unknown>, now: Date) {
  // Not in one transaction: a refused code has to stay used up, and a throw would roll that back.
  if (form.grant_type === "authorization_code") return redeemCode(db, form, now);
  return tx(db, () => {
    if (form.grant_type === "refresh_token") {
      const hash = sha256(String(form.refresh_token ?? ""));
      const row = db
        .prepare("SELECT t.grant_id, t.expires_at, g.client_id FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id WHERE t.token_hash = ? AND t.kind = 'refresh'")
        .get(hash) as { grant_id: string; expires_at: string; client_id: string } | undefined;
      if (!row || row.expires_at <= iso(now)) throw new OAuthError("invalid_grant", "The refresh token has expired or was already used. Connect again.");
      if (form.client_id !== undefined && form.client_id !== row.client_id) throw new OAuthError("invalid_grant", "The refresh token was issued to a different client.");
      db.prepare("DELETE FROM oauth_tokens WHERE token_hash = ?").run(hash);
      return tokensFor(db, row.grant_id, now);
    }
    throw new OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token.");
  });
}

/** A code for tokens. It's used up whether or not the rest checks out. */
function redeemCode(db: DB, form: Record<string, unknown>, now: Date) {
  const row = db.prepare("SELECT client_id, key_hash, redirect_uri, challenge, expires_at FROM oauth_codes WHERE code_hash = ?").get(sha256(String(form.code ?? ""))) as
    | { client_id: string; key_hash: string; redirect_uri: string; challenge: string; expires_at: string }
    | undefined;
  // One use only, whatever happens next.
  if (row) db.prepare("DELETE FROM oauth_codes WHERE code_hash = ?").run(sha256(String(form.code)));
  if (!row || row.expires_at <= iso(now)) throw new OAuthError("invalid_grant", "The code has expired or was already used.");
  if (form.client_id !== undefined && form.client_id !== row.client_id) throw new OAuthError("invalid_grant", "The code was issued to a different client.");
  if (form.redirect_uri !== undefined && form.redirect_uri !== row.redirect_uri) throw new OAuthError("invalid_grant", "redirect_uri doesn't match the one the code was issued for.");
  const verifier = String(form.code_verifier ?? "");
  if (createHash("sha256").update(verifier).digest("base64url") !== row.challenge) throw new OAuthError("invalid_grant", "code_verifier doesn't match the code_challenge.");
  return tx(db, () => {
    // Connecting the same app again replaces its old connection, so it's listed once.
    db.prepare("DELETE FROM oauth_grants WHERE client_id = ? AND key_hash IN (SELECT key_hash FROM places WHERE person_id IN (SELECT person_id FROM places WHERE key_hash = ?))").run(row.client_id, row.key_hash);
    const grantId = newId();
    db.prepare("INSERT INTO oauth_grants (id, client_id, key_hash, created_at) VALUES (?, ?, ?, ?)").run(grantId, row.client_id, row.key_hash, iso(now));
    dropKeys(db);
    return tokensFor(db, grantId, now);
  });
}

/** The key an access token acts with, or undefined when it isn't (or is no longer) good, or has no trips left.
 *  A token works on one of the two doors: dundundun's (/api/connected) or everyone else's (/mcp), so what someone allowed is all it gets. */
export function keyForAccessToken(db: DB, token: string, now: Date, door: "tasks" | "mcp"): string | undefined {
  const row = db
    .prepare(
      `SELECT g.id AS grant_id, g.key_hash, g.last_used_at FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id JOIN oauth_clients c ON c.id = g.client_id
       WHERE (instr(c.redirect_uris, ?) > 0) = ? AND t.token_hash = ? AND t.kind = 'access' AND t.expires_at > ? AND EXISTS (SELECT 1 FROM places x WHERE x.key_hash = g.key_hash)`,
    )
    .get(DUNDUNDUN_REDIRECT, door === "tasks" ? 1 : 0, sha256(token), iso(now)) as { grant_id: string; key_hash: string; last_used_at: string | null } | undefined;
  if (!row) return undefined;
  // It's shown to the day, so it's written at most once an hour.
  if (!row.last_used_at || now.getTime() - Date.parse(row.last_used_at) > 3600_000) db.prepare("UPDATE oauth_grants SET last_used_at = ? WHERE id = ?").run(iso(now), row.grant_id);
  return row.key_hash;
}

/** The apps someone has let in as themselves, newest first. */
export function connectionsOf(db: DB, personId: string): Connection[] {
  return db
    .prepare(
      `SELECT g.id, c.name, g.last_used_at AS lastUsedAt FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id JOIN places x ON x.key_hash = g.key_hash
       WHERE x.person_id = ? ORDER BY g.created_at DESC, g.rowid DESC`,
    )
    .all(personId) as unknown as Connection[];
}

/** Disconnects an app, from every trip it had: its tokens stop working at once. Someone else's is the same as none. */
export function disconnect(db: DB, personId: string, grantId: string) {
  db.prepare("DELETE FROM oauth_grants WHERE id = ? AND key_hash IN (SELECT key_hash FROM places WHERE person_id = ?)").run(grantId, personId);
  dropKeys(db);
}

/** An app's places on trips go with its connection, or with the code nobody traded. */
const dropKeys = (db: DB) => {
  for (const t of ["devices", "sessions"]) db.exec(`DELETE FROM ${t} WHERE key_hash LIKE 'app:%' AND key_hash NOT IN (SELECT key_hash FROM oauth_grants) AND key_hash NOT IN (SELECT key_hash FROM oauth_codes)`);
};

/** Clears expired codes and tokens, grants nothing can use anymore, and clients that never got a grant. Run when an app registers, which is when there's something new to clear. */
export function sweepOAuth(db: DB, now: Date) {
  const t = iso(now);
  db.prepare("DELETE FROM oauth_codes WHERE expires_at <= ?").run(t);
  db.prepare("DELETE FROM oauth_tokens WHERE expires_at <= ?").run(t);
  db.exec("DELETE FROM oauth_grants WHERE NOT EXISTS (SELECT 1 FROM oauth_tokens WHERE grant_id = oauth_grants.id) OR NOT EXISTS (SELECT 1 FROM places x WHERE x.key_hash = oauth_grants.key_hash)");
  db.prepare(`DELETE FROM oauth_clients WHERE created_at <= ? AND ${WAITING}`).run(iso(new Date(now.getTime() - 86400_000)));
  dropKeys(db);
}
