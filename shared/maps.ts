// Google Maps links need no key: https://developers.google.com/maps/documentation/urls/get-started

/** 51°21'24.1"N 55°33'50.5"W, which is how Google Maps writes a spot when a pin is opened. */
function fromDegrees(text: string): { lat: number; lng: number } | null {
  const D = `(\\d{1,3})\\s*°\\s*(\\d{1,2})\\s*['′]\\s*(\\d{1,2}(?:\\.\\d+)?)\\s*(?:"|″|'')\\s*`;
  const m = new RegExp(`^\\s*${D}([NS])[\\s,]*${D}([EW])\\s*$`, "i").exec(text);
  if (!m) return null;
  const at = (i: number) => {
    const [d, min, sec] = [Number(m[i]), Number(m[i + 1]), Number(m[i + 2])];
    const n = Math.round((d + min / 60 + sec / 3600) * 1e6) / 1e6;
    return min < 60 && sec < 60 ? (/[SW]/i.test(m[i + 3]) ? -n : n) : NaN;
  };
  const [lat, lng] = [at(1), at(5)];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Finds the spot in what someone pastes: "51.36, -55.58", degrees and minutes, or a long Google Maps link. A house's own pin comes before the middle of the map. */
export function spotIn(text: string): { lat: number; lng: number } | null {
  const degrees = fromDegrees(text);
  if (degrees) return degrees;
  const N = "(-?\\d{1,3}\\.\\d+)";
  const all = [...text.matchAll(new RegExp(`!3d${N}!4d${N}`, "g"))];
  const m = all.at(-1) ?? new RegExp(`[?&](?:q|query|viewpoint|ll|center)=${N}(?:,|%2C)\\+?${N}`).exec(text) ?? new RegExp(`@${N},${N}`).exec(text) ?? new RegExp(`^\\s*${N}\\s*,\\s*${N}\\s*$`).exec(text);
  if (!m) return null;
  const [lat, lng] = [Number(m[1]), Number(m[2])];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
export const mapOf = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
export const streetViewLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
export const fromAboveLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lng}&zoom=18&basemap=satellite`;

const MAPS = /^(?:(?:www\.|maps\.)?google\.(?:com|co|[a-z]{2})(?:\.[a-z]{2})?|maps\.app\.goo\.gl|goo\.gl|maps\.apple(?:\.com)?)$/;
/** Whether a link opens a map, from Google's or Apple's own app or site. */
export function isMapLink(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const u = new URL(text);
  return MAPS.test(u.hostname) && (u.hostname.startsWith("maps.") || u.pathname.startsWith("/maps"));
}
const words = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, " ")).trim(); } catch { return ""; } };
/** What someone pasted out of a maps app: the link, and the place's name and address where the link or the words before it say. Null when it isn't one. */
export function placeFrom(text: string): { url: string; name: string; address: string } | null {
  const found = /https?:\/\/\S+/.exec(text);
  if (!found || !isMapLink(found[0])) return null;
  const u = new URL(found[0]), asked = u.searchParams.get("name") ?? u.searchParams.get("q") ?? u.searchParams.get("query") ?? "";
  const named = words(/\/maps\/(?:place|search)\/([^/@]+)/.exec(u.pathname)?.[1] ?? "") || asked.trim();
  const said = text.slice(0, found.index).replace(/[\s:,-]+$/, "").trim() || (spotIn(named) ? "" : named);
  // "Blue Door Bakery, 12 Main St, Gull Cove" is all of it, and its name is what comes first.
  const name = said.split(",")[0]!.trim();
  return { url: found[0], name, address: (u.searchParams.get("address") ?? "").trim() || said };
}

/** Where something is for a map: the pin in its link when there is one, or what it says. */
export function pointOf(i: { place: string; url: string }): string {
  const pin = isMapLink(i.url) ? spotIn(i.url) : null;
  return pin ? `${pin.lat},${pin.lng}` : i.place;
}
/** Google Maps takes a start, an end and nine places between. */
const MOST_POINTS = 11;
/** One link for a whole day: from where they woke up, through what has a place, to where they sleep. Null when there's nothing to see on it. */
export function dayRoute(from: string, places: string[], to: string): string | null {
  const there = places.filter(Boolean);
  if (there.length < 2 && !(there.length && from && to && from !== to)) return null;
  const all = [from, ...there, to].filter((p, i, list) => p && p !== list[i - 1]);
  if (all.length < 2 || all.length > MOST_POINTS) return null;
  const part = (k: string, v: string) => `&${k}=${encodeURIComponent(v)}`, between = all.slice(1, -1).join("|");
  return `https://www.google.com/maps/dir/?api=1${part("origin", all[0]!)}${part("destination", all.at(-1)!)}${between ? part("waypoints", between) : ""}`;
}
