import { useState } from "react";
import type { Person } from "../../shared/types.ts";
import { reminder } from "../../shared/remind.ts";
import { send, useTrip } from "./ctx.ts";
import { Btn, Field, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

/** One text with everything someone still has to do. */
export function RemindSheet({ person: p, link, onClose }: { person: Person; link: string; onClose: () => void }) {
  const { trip, today } = useTrip();
  return <MessageSheet title={`Remind ${p.name}`} text={reminder(trip, p, today, link)} hint="Change anything you like. You choose how to send it, such as a text." onClose={onClose} />;
}

/** A text written for a planner, to change or send as it is. It goes from their own phone, so it's from them. It stays open until it's sent or copied,
 *  so what they wrote isn't lost. */
export function MessageSheet({ title, text: written, hint, onSent, onClose }: { title: string; text: string; hint: string; onSent?: () => unknown; onClose: () => void }) {
  const { say } = useTrip();
  const [text, setText] = useState(written);
  const [, edited] = useOpened(text);
  return (
    <Sheet title={title} unsaved={edited} onClose={onClose}>
      <div className="message"><Field label="Your message" area value={text} onChange={(e) => setText(e.target.value)} hint={hint} /></div>
      <Btn kind="main" disabled={!text.trim()} onClick={async () => { if (await send(text, say)) { onClose(); await onSent?.(); } }}>Send it</Btn>
    </Sheet>
  );
}
