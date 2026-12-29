import { createContext, useContext } from "react";
import type { Person, TripView } from "../../shared/types.ts";
import { rangeText } from "../../shared/dates.ts";

export interface Ctx {
  trip: TripView;
  me: Person;
  planner: boolean;
  /** Today where this phone is, "2027-07-10". */
  today: string;
  /** The day and time where the trip is, for what's on the plan now. `today` is the phone's, for deadlines. */
  there: { day: string; time: string };
  /** Sends a change to the trip and shows what came back. False when it didn't work, and the reason is on the screen. */
  act: (method: string, path: string, body?: unknown, done?: string) => Promise<boolean>;
  /** The same for a request that answers with something else too. */
  take: (t: TripView) => void;
  say: (message: string, bad?: boolean) => void;
}
export const TripContext = createContext<Ctx | null>(null);
export const useTrip = () => useContext(TripContext)!;
export const nameOf = (trip: TripView, id: string | null) => trip.people.find((p) => p.id === id)?.name ?? "Someone";
export const names = (list: string[]) => (list.length < 3 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
export const datesText = (t: { startsOn: string | null; endsOn: string | null }) => (t.startsOn && t.endsOn ? rangeText(t.startsOn, t.endsOn) : "Dates not picked yet");
export const go = (path: string) => { location.hash = path; };
export const timeText = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const driveText = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} hr${n % 60 ? ` ${n % 60} min` : ""}`);
/** "45", "$1,200.50" to cents, or null when it isn't an amount. */
export const toCents = (s: string) => {
  const t = s.replace(/[$,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null;
};
export const centsText = (n: number | null) => (n == null ? "" : (n / 100).toFixed(n % 100 ? 2 : 0));
export const directions = (place: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`;
export const mapOf = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
export const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");
/** Offers the phone's own way to send something, or copies it. */
export async function send(text: string, say: Ctx["say"]) {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(text); say("Copied. Paste it into a message."); }
  catch { say("Couldn't copy that. Select it and copy it yourself.", true); }
}
