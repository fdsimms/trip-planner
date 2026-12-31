import { lookup } from "node:dns";
import { get } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { HttpError } from "./errors.ts";
import { MAX_PHOTO } from "./stays.ts";
import { APP_NAME } from "../../shared/app.ts";

// A picture from an address, for Claude to add to a place (mcp.ts). The server fetches whatever it's given, so it must never
// reach anything private: Fly's internal network (fdaa::/16), localhost, the LAN ranges. The check runs inside the connection's
// own DNS lookup, so a name can't resolve to a public address for the check and a private one for the request.

/** True for an address the internet can route to; false for loopback, private, link-local and the like. */
export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || b === 0)) return false;
    return !(a === 198 && (b === 18 || b === 19));
  }
  if (v !== 6) return false;
  const s = ip.toLowerCase();
  // ::/96 and everything that carries an IPv4 address inside it, mapped ones and 6to4 included, is refused outright.
  if (s.startsWith("::") || s.startsWith("2002:") || s.startsWith("64:ff9b:") || s.startsWith("2001:db8:")) return false;
  const first = parseInt(s.split(":")[0] || "0", 16);
  // Unique local (Fly's fdaa::/16), link-local and multicast.
  return (first & 0xfe00) !== 0xfc00 && (first & 0xffc0) !== 0xfe80 && (first & 0xff00) !== 0xff00;
}

/** For a connection of its own, so a name is looked up once: what's checked is what's connected to. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return callback(err, "");
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) return callback(new Error("private address"), "");
    if (options.all) (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    else callback(null, list[0].address, list[0].family);
  });
};

const CANT = "Couldn't get that picture. Give the address of the picture itself, starting with https://, or add it in the app.";
const TOO_BIG = "That picture is too big. Try a smaller one.";

/** The bytes at an https address. What they are is checked where they're saved (addPhoto). */
export function fetchPicture(raw: string, hops = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const no = (message = CANT) => reject(new HttpError(400, message));
    let url: URL;
    try { url = new URL(raw.trim()); } catch { return no(); }
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // An address written straight in has no name to look up, so it's checked here.
    if (url.protocol !== "https:" || url.port || (isIP(host) && !isPublicAddress(host))) return no();
    const req = get(url, { lookup: publicLookup, signal: AbortSignal.timeout(10_000), headers: { Accept: "image/jpeg,image/png,image/webp", "User-Agent": `${APP_NAME}/1.0` } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        if (hops >= 4) return no();
        let next: string;
        try { next = new URL(res.headers.location, url).href; } catch { return no(); }
        return void fetchPicture(next, hops + 1).then(resolve, reject);
      }
      if (status !== 200) { res.destroy(); return no(); }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_PHOTO) { res.destroy(); return no(TOO_BIG); }
        chunks.push(c);
      });
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", () => no());
    });
    req.on("error", () => no());
  });
}
