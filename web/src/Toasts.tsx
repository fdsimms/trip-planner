import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

// An open panel is in front of everything else on the page, whatever its z-index, and nothing outside it can be tapped or is read
// aloud. So a message is drawn in the panel in front, or a refusal would be hidden behind the button that was refused.
let open: HTMLElement[] = [];
const asking = new Set<() => void>();
const set = (next: HTMLElement[]) => { open = next; for (const f of asking) f(); };
/** Says that a panel has opened, and gives back what to call when it closes. */
export const inFront = (panel: HTMLElement) => { set([...open, panel]); return () => set(open.filter((p) => p !== panel)); };
const listen = (f: () => void) => { asking.add(f); return () => void asking.delete(f); };

/** Something to say on the trip that's about to open. */
let next = "";
export const sayNext = (text: string) => { next = text; };
export const takeNext = () => { const text = next; next = ""; return text; };

export interface Toast { text: string; bad: boolean; n: number; /** Stays until it's tapped, for what they may not be looking at the screen for. */ stays?: boolean }
export function Toasts({ toast, onClose }: { toast: Toast | null; onClose: () => void }) {
  const panel = useSyncExternalStore(listen, () => open.at(-1));
  const said = toast && <button key={toast.n} type="button" className={`toast ${toast.bad ? "bad" : ""}`} onClick={onClose}>{toast.text}{toast.stays && <><br /><u>OK</u></>}</button>;
  // Each place is there before it has anything to say, so a screen reader reads it out.
  return <><div className="toasts" aria-live="polite">{!panel && said}</div>{panel && createPortal(<div className="toasts" aria-live="polite">{said}</div>, panel)}</>;
}
