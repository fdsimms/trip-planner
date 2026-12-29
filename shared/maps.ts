// Google Maps links need no key: https://developers.google.com/maps/documentation/urls/get-started

/** Finds the spot in what someone pastes: "51.36, -55.58", or a long Google Maps link. A house's own pin comes before the middle of the map. */
export function spotIn(text: string): { lat: number; lng: number } | null {
  const N = "(-?\\d{1,3}\\.\\d+)";
  const all = [...text.matchAll(new RegExp(`!3d${N}!4d${N}`, "g"))];
  const m = all.at(-1) ?? new RegExp(`[?&](?:q|query|viewpoint|ll|center)=${N}(?:,|%2C)\\+?${N}`).exec(text) ?? new RegExp(`@${N},${N}`).exec(text) ?? new RegExp(`^\\s*${N}\\s*,\\s*${N}\\s*$`).exec(text);
  if (!m) return null;
  const [lat, lng] = [Number(m[1]), Number(m[2])];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
export const streetViewLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
export const fromAboveLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lng}&zoom=18&basemap=satellite`;
