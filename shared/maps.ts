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
export const streetViewLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
export const fromAboveLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lng}&zoom=18&basemap=satellite`;
