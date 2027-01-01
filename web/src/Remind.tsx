import { type ReactNode, useState } from "react";
import type { Person } from "../../shared/types.ts";
import { reminder } from "../../shared/remind.ts";
import { send, useTrip } from "./ctx.ts";
import { Btn, Choice, Field, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

/** One text with everything someone still has to do. */
export function RemindSheet({ person: p, link, onClose }: { person: Person; link: string; onClose: () => void }) {
  const { trip, today } = useTrip();
  return <MessageSheet title={`Remind ${p.name}`} text={reminder(trip, p, today, link)} hint="Change anything you like. You choose how to send it, such as a text." onClose={onClose} />;
}

/** A text written for a planner, to change or send as it is. It goes from their own phone, so it's from them. It stays open until it's sent or copied,
 *  so what they wrote isn't lost. */
export function MessageSheet({ title, text: written, hint, extra, children, onSent, onClose }: { title: string; text: string; hint: string; /** What's left out of it until they say so, and goes at the end. */ extra?: { ask: string; hint: string; text: string }; children?: ReactNode; onSent?: () => unknown; onClose: () => void }) {
  const { say } = useTrip();
  const [text, setText] = useState(written), [added, setAdded] = useState(false);
  const [was, edited] = useOpened(text);
  // What they've written stays. When they've changed the part that's coming out, it starts over, so nothing they said no to is left in it.
  const put = (on: boolean) => { if (!extra || on === added) return; setAdded(on); setText(on ? text.trimEnd() + extra.text : text.includes(extra.text) ? text.replace(extra.text, "") : was); };
  return (
    <Sheet title={title} unsaved={edited && text !== was + (extra?.text ?? "")} onClose={onClose}>
      {extra && <div><Choice label={extra.ask} value={added ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes"]]} onChange={(v) => put(v === "yes")} /><p className="hint">{extra.hint}</p></div>}
      <div className="message"><Field label="Your message" area value={text} onChange={(e) => setText(e.target.value)} hint={hint} /></div>
      <Btn kind="main" disabled={!text.trim()} onClick={async () => { if (await send(text, say)) { onClose(); await onSent?.(); } }}>Send it</Btn>
      {children}
    </Sheet>
  );
}
