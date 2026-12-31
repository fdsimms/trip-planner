// Phone numbers: what counts as one, and the address that opens the phone's own calling or texting. Nothing here knows whether anybody called.
import { countryOf } from "./rideApps.ts";
import type { TripView } from "./types.ts";

export const MOST_NUMBER = 40;
/** The number, and what to press once somebody answers: "902-555-0142 ext. 5", or with a comma, which is what a phone's own keys have. */
const PARTS = /^(\+?[\d\s()./-]+?)(?:(?:[\s,;]*(?:ext\.?|extension|x|#)|\s*[,;])\s*(\d{1,6}))?$/i;
const digits = (s: string) => s.replace(/\D/g, "");

/** Whether it can be called: numbers, with an extension or without. */
export function isNumber(s: string): boolean {
  const main = digits(PARTS.exec(s.trim())?.[1] ?? "");
  return main.length >= 3 && main.length <= 18;
}
/** "+44 (0)20" is one or the other: with the country code, the 0 isn't dialed. */
const dialed = (s: string) => { const main = PARTS.exec(s.trim())?.[1] ?? s; return main.trim().startsWith("+") ? `+${digits(main.replace(/\(0\)/g, ""))}` : digits(main); };
/** Two seconds after it's answered, the extension is pressed too. */
export const callLink = (s: string): string => { const more = PARTS.exec(s.trim())?.[2]; return `tel:${dialed(s)}${more ? `,${more}` : ""}`; };
export const textLink = (s: string): string => `sms:${dialed(s)}`;

/** A map's number for a place, or "" when it can't be used. Some places have several there, and the first one is the main one. */
export function mapNumber(v: unknown): string {
  const first = typeof v === "string" ? v.split(";")[0].trim() : "";
  return first.length <= MOST_NUMBER && isNumber(first) ? first : "";
}

/** Whether a number needs its country code to work the whole trip: the places, the flights and the time zones aren't all in one country. */
export const manyCountries = (trip: Pick<TripView, "timeZone" | "timeChanges" | "zones">): boolean =>
  new Set([...Object.values(trip.zones ?? {}), trip.timeZone, ...trip.timeChanges.map((c) => c.zone)].filter(Boolean).map((zone) => countryOf(zone) ?? zone)).size > 1;
