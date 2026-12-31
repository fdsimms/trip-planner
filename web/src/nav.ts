// Back goes to the page they came from. Each entry in the browser's history remembers the page before it, so it's known after a reload too,
// and a page with nothing before it (opened from a link) goes to the page it sits under.
import { letGo } from "./unsaved.ts";

const same = (a: string, b: string) => a.replace(/\/$/, "") === b.replace(/\/$/, "");
const from = () => (history.state as { from?: string } | null)?.from;

/** For a page that's just arrived. One that has been here before already knows where it came from. */
export function arrived(before: string) {
  if (history.state == null) history.replaceState({ from: before }, "");
}

/**
 * Leaves a page that shouldn't be come back to, such as a form that's been saved: back to `to` if that's where they came from,
 * and in this page's place otherwise.
 */
export function leaveTo(to: string) {
  letGo();
  const before = from();
  if (before !== undefined && same(before, to)) return history.back();
  history.replaceState(history.state, "", to);
  dispatchEvent(new HashChangeEvent("hashchange"));
}

/** What a back button does. `under` is where it goes when there's no page before this one. */
export function goBack(under: string) {
  letGo();
  if (from() !== undefined) history.back();
  else leaveTo(under);
}
