import { useCallback, useEffect, useRef, useState } from "react";
import type { TripView } from "../../shared/types.ts";
import type { Held } from "../../shared/held.ts";
import { api, type ApiError } from "./api.ts";

// Kept on the device too, so closing the app on a road with no signal loses nothing.
const here = new Map<string, Held[]>();
const read = (key: string): Held[] => {
  if (here.has(key)) return here.get(key)!;
  try { return JSON.parse(localStorage.getItem(key) ?? "[]") as Held[]; } catch { return []; }
};
const write = (key: string, held: Held[]) => {
  here.set(key, held);
  try { if (held.length) localStorage.setItem(key, JSON.stringify(held)); else localStorage.removeItem(key); } catch { /* It's still held while the page is open. */ }
};
export const madeId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9)))).replace(/\+/g, "-").replace(/\//g, "_");

/** What one person changed on one trip with no signal, in the order they did it. */
export function useHeld(trip: string, me: string | undefined, take: (t: TripView) => void, say: (text: string, bad?: boolean, stays?: boolean) => void) {
  const key = me ? `held-${trip}-${me}` : "";
  const [held, setHeld] = useState<Held[]>([]);
  const sending = useRef(false);
  useEffect(() => setHeld(key ? read(key) : []), [key]);
  const set = useCallback((next: Held[]) => { write(key, next); setHeld(next); }, [key]);
  const hold = useCallback((h: Held) => set([...read(key), h]), [key, set]);
  const flush = useCallback(async () => {
    if (!key || sending.current || !read(key).length) return;
    sending.current = true;
    let [last, refused]: [TripView | null, string] = [null, ""];
    try {
      while (read(key).length) {
        const [h] = read(key);
        // Shown before it stops being held, so nothing flickers back.
        try { last = await api<TripView>(h.method, `/trips/${trip}${h.path}`, h.body, 10_000); take(last); }
        catch (e) { if ((e as ApiError).status === 0) break; refused = (e as Error).message; }
        set(read(key).slice(1));
      }
    } finally { sending.current = false; }
    if (refused) say(`Something you changed with no signal couldn't be saved. ${refused}`, true, true);
    else if (last && !read(key).length) say("You're back online. Your changes are saved.");
  }, [key, trip, take, say, set]);
  return { held, hold, flush };
}
