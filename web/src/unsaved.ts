import { looking } from "./looking.ts";
import { createContext, useContext, useEffect, useRef } from "react";
import { same } from "../../shared/edits.ts";

// What's been typed or picked and isn't saved. Closing a panel (`Sheet`, ui.tsx) or leaving a page (App.tsx) asks first,
// rather than throwing it away.

/** Everything unsaved right now, with the panel it's in, or "" for the page itself. */
const all = new Map<symbol, string>();
/** Set by a panel for what's in it. */
export const Within = createContext("");

/** Says whether this has something unsaved in it. */
export function useUnsaved(is: boolean, within?: string) {
  const outer = useContext(Within), at = within ?? outer;
  useEffect(() => {
    // Nothing typed while looking as somebody else is going anywhere, so leaving it doesn't ask.
    if (!is || looking()) return;
    const one = Symbol();
    all.set(one, at);
    return () => { all.delete(one); };
  }, [is, at]);
}
export const anyUnsaved = (within?: string) => (within === undefined ? all.size > 0 : [...all.values()].includes(within));
/** Once it's saved, or they've said to leave it. */
export const letGo = () => all.clear();

/** What a form held when it was opened, and whether that has changed. */
export function useOpened<T>(now: T): [was: T, edited: boolean] {
  const was = useRef(now).current;
  return [was, !same(was, now)];
}

/** Runs when they leave the page, whichever way they do it. */
export function useLeaving(run: () => void) {
  const now = useRef(run);
  useEffect(() => { now.current = run; });
  useEffect(() => () => now.current(), []);
}
