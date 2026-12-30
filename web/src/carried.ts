import { useEffect, useSyncExternalStore } from "react";
import { isCarried, isPdf } from "../../shared/tickets.ts";
import type { Ticket, TripView } from "../../shared/types.ts";

// Keeps your tickets on the phone as soon as the trip is opened, so they open at a gate with no signal. Which ones is `isCarried`. They're with the trip's
// other answers, which signing out deletes (SignIn.tsx), and what draws a PDF is with the app itself (web/public/sw.js has both names).
const DATA = "data-v1", SHELL = "shell-v2";

export const ticketUrl = (tripId: string, ticketId: string) => `/api/trips/${tripId}/tickets/${ticketId}`;

let here: ReadonlySet<string> = new Set();
const watching = new Set<() => void>();
const nowHere = (urls: ReadonlySet<string>) => { here = urls; for (const tell of watching) tell(); };
const watch = (tell: () => void) => { watching.add(tell); return () => void watching.delete(tell); };
/** Whether all of these are on this phone now, which is only said once it's true. */
export function useSaved(tripId: string, tickets: Ticket[]): boolean {
  const all = useSyncExternalStore(watch, () => here);
  return tickets.length > 0 && tickets.every((t) => all.has(ticketUrl(tripId, t.id)));
}

async function carry(trip: TripView, fresh: boolean) {
  // What answers with no signal has to be running before anything can be called saved. Where it can't be, this waits for good.
  await navigator.serviceWorker.ready;
  const cache = await caches.open(DATA), all = trip.tickets ?? [];
  // One that was taken off, or that isn't theirs to open anymore, doesn't stay behind. A copy of the trip from before may not know about a new one.
  const urls = new Set(all.map((t) => ticketUrl(trip.id, t.id)));
  if (fresh) for (const req of await cache.keys()) { const { pathname } = new URL(req.url); if (pathname.startsWith(ticketUrl(trip.id, "")) && !urls.has(pathname)) await cache.delete(req); }
  const saved = new Set<string>();
  let draws: typeof import("./pdf.ts") | null = null;
  for (const t of all.filter((x) => isCarried(x, trip))) {
    const url = ticketUrl(trip.id, t.id), have = await cache.match(url);
    if (!have && !fresh) continue;
    if (isPdf(t) && !draws && fresh) {
      draws = await import("./pdf.ts");
      const shell = await caches.open(SHELL);
      for (const file of draws.NEEDED) if (!(await shell.match(file))) await shell.add(file);
    }
    if (!have) {
      const res = await fetch(url);
      if (!res.ok) continue;
      await cache.put(url, res.clone());
      // One that can't be read can still be opened as it is.
      if (isPdf(t)) await draws!.readThrough(await res.arrayBuffer()).catch(() => {});
    }
    saved.add(url);
  }
  nowHere(new Set([...[...here].filter((u) => !u.startsWith(ticketUrl(trip.id, ""))), ...saved]));
}

let busy: Promise<unknown> = Promise.resolve();
/** Runs again whenever the trip is read again, which costs nothing once they're all here. With no signal, what's missing waits for the next time. */
export function useCarry(trip: TripView | null, fresh: boolean) {
  useEffect(() => {
    if (!trip?.tickets || !import.meta.env.PROD || !("serviceWorker" in navigator) || !("caches" in window)) return;
    busy = busy.then(() => carry(trip, fresh)).catch(() => {});
  }, [trip, fresh]);
}
