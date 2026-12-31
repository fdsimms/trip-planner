import { createContext, useContext } from "react";
import type { Person, TripView } from "../../shared/types.ts";
import { rangeText } from "../../shared/dates.ts";
import { letGo } from "./unsaved.ts";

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
/** Someone by their id, coming or not: who isn't anymore can still have said something, paid or be owed. */
export const personOf = (trip: TripView, id: string | null) => trip.people.find((p) => p.id === id) ?? trip.off?.find((p) => p.id === id);
export const nameOf = (trip: TripView, id: string | null) => personOf(trip, id)?.name ?? "Someone";
export { names } from "../../shared/names.ts";
export const datesText = (t: { startsOn: string | null; endsOn: string | null }) => (t.startsOn && t.endsOn ? rangeText(t.startsOn, t.endsOn) : "Dates not picked yet");
/** The app's own way to another page, after saving or deleting, so it never asks about what isn't saved. */
export const go = (path: string) => { letGo(); location.hash = path; };
export { timeText } from "../../shared/dates.ts";
export const driveText = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} hr${n % 60 ? ` ${n % 60} min` : ""}`);
export const centsText = (n: number | null) => (n == null ? "" : (n / 100).toFixed(n % 100 ? 2 : 0));
export const directions = (place: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`;
export const mapOf = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
export const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");
/** Copies something short, such as an address, to paste in another app. */
export async function copyText(text: string, say: Ctx["say"]) {
  try { await navigator.clipboard.writeText(text); say("Copied"); } catch { say("Couldn't copy it. Press and hold to copy it yourself.", true); }
}
/** Offers the phone's own way to send something, or copies it. False when they backed out or it couldn't be copied. */
export async function send(text: string, say: Ctx["say"]) {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text }); return true; } catch (e) { if ((e as Error).name === "AbortError") return false; }
  }
  try { await navigator.clipboard.writeText(text); say("Copied. Paste it into a message."); return true; }
  catch { say("Couldn't copy that. Select it and copy it yourself.", true); return false; }
}
