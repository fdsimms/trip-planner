// A planner looking at their trip as somebody else gets it ("See what Bea sees", on Who's coming). While they are, `api` asks for that person's view and
// refuses everything that would save, whatever button was pressed, so no screen has to know. It isn't kept anywhere: opening the app again is your own view.
import { useSyncExternalStore } from "react";

export interface Looking { trip: string; person: string }
export const ONLY_LOOKING = "You're only looking, so nothing was changed.";

let now: Looking | null = null;
const watching = new Set<() => void>();
const set = (next: Looking | null) => { now = next; for (const tell of watching) tell(); };
export const startLooking = (trip: string, person: string) => set({ trip, person });
export const stopLooking = () => { if (now) set(null); };
export const looking = () => now;
export const useLooking = () => useSyncExternalStore((tell) => { watching.add(tell); return () => void watching.delete(tell); }, looking);

/** Where a request goes while looking, or null when it isn't one that can be made. */
export function lookingPath(method: string, path: string, at: Looking): string | null {
  if (method !== "GET") return null;
  const own = `/trips/${at.trip}`, theirs = `${own}/as/${at.person}`;
  if (path === own) return theirs;
  if (path === `${own}/changes`) return `${theirs}/changes`;
  // Anything else under the trip would answer with the planner's own (where to send things in, say). The rest isn't about anyone.
  return path.startsWith(`${own}/`) ? null : path;
}
