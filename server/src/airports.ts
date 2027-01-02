import { readFileSync } from "node:fs";
import type { Spot } from "../../shared/places.ts";
import type { Place } from "../../shared/warnings.ts";

// Which airport is meant by what somebody typed, from a list the server has (airports.txt). Geoapify doesn't know their codes, and the code is what people have.

/** `names` are the airport's own and then its towns, and only an airport with regular flights has any. */
interface Airport extends Place { code: string; names: string[] }
let all: Map<string, Airport> | null = null;
/** Without accents or capitals, or the words that every airport has. */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\b(international|intl|airport|air port)\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function airports(): Map<string, Airport> {
  if (all) return all;
  all = new Map();
  let zone = "";
  for (const line of readFileSync(new URL("./airports.txt", import.meta.url), "utf8").split("\n")) {
    if (line.startsWith("@")) zone = line.slice(1);
    if (!/^[A-Z]{3} /.test(line)) continue;
    const [code, lat, lng, ...rest] = line.split(" "), names = rest.join(" ").split("|").filter(Boolean);
    all.set(code!, { code: code!, lat: Number(lat), lng: Number(lng), zone, names: names.map(plain), name: `${names[0] ?? "Airport"} (${code})` });
  }
  return all;
}
/** A whole name with the words every airport has left in, without the code after it. */
const whole = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\([a-z]{3}\)\s*$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const place = ({ lat, lng, zone, name }: Airport): Place => ({ lat, lng, zone, name });

/** Nobody drives further than this to an airport, so one with the same name that's further isn't theirs. In degrees, near enough. */
const NEAR = 4;
/** The last few that were asked about. A page asks for the same ones for everybody on the trip, and going by a name looks through the whole list. */
const lately = new Map<string, Place | null>();
export function airportIn(words: string, near: Spot | null): Place | null {
  const key = `${words}|${near ? `${near.lat},${near.lng}` : ""}`;
  if (lately.has(key)) return lately.get(key)!;
  if (lately.size > 500) lately.clear();
  const found = find(words, near);
  lately.set(key, found);
  return found;
}
/** "Las Vegas (LAS)", "LAS", "Fly from LAS", "Harry Reid International Airport", or "Las Vegas" when there's one airport called that near where they are. Null when it could be more than one. */
function find(words: string, near: Spot | null): Place | null {
  const list = airports(), typed = words.trim();
  const inside = [...typed.matchAll(/\(([A-Za-z]{3})\)/g)].map((m) => m[1]!.toUpperCase()).filter((c) => list.has(c));
  if (inside.length) return place(list.get(inside.at(-1)!)!);
  if (/^[A-Za-z]{3}$/.test(typed) && list.has(typed.toUpperCase())) return place(list.get(typed.toUpperCase())!);
  // Three capitals are a code only among other letters: "NEW YORK" isn't the one in New Orleans.
  const codes = /\p{Ll}/u.test(typed) ? [...new Set(typed.match(/\b[A-Z]{3}\b/g) ?? [])].filter((c) => list.has(c)) : [];
  if (codes.length === 1) return place(list.get(codes[0]!)!);
  // An airport's whole name, as a maps app gives it, says which one as surely as its code does.
  const full = whole(typed.split(",")[0]!), called = /\b(airport|jetport)\b/.test(full) ? [...list.values()].filter((a) => whole(a.name) === full) : [];
  if (called.length === 1) return place(called[0]!);
  const said = plain(typed.split(",")[0]!);
  if (!near || said.length < 3) return null;
  const close = [...list.values()].filter((a) => a.names.length && Math.abs(a.lat - near.lat) < NEAR && Math.abs(a.lng - near.lng) * Math.cos((near.lat * Math.PI) / 180) < NEAR);
  const same = close.filter((a) => a.names.includes(said)), part = close.filter((a) => a.names.some((n) => ` ${n} `.includes(` ${said} `)));
  const one = same.length ? same : part;
  return one.length === 1 ? place(one[0]!) : null;
}
