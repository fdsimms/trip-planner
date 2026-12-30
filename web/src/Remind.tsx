import { useState } from "react";
import type { Person } from "../../shared/types.ts";
import { reminder } from "../../shared/remind.ts";
import { send, useTrip } from "./ctx.ts";
import { Btn, Field, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

/** One text with everything someone still has to do. It goes from the planner's own phone, so it's from them. */
export function RemindSheet({ person: p, link, onClose }: { person: Person; link: string; onClose: () => void }) {
  const { trip, today, say } = useTrip();
  const [text, setText] = useState(() => reminder(trip, p, today, link));
  const [, edited] = useOpened(text);
  return (
    <Sheet title={`Remind ${p.name}`} unsaved={edited} onClose={onClose}>
      <div className="message"><Field label="Your message" area value={text} onChange={(e) => setText(e.target.value)} hint="Change anything you like. You choose how to send it, such as a text." /></div>
      <Btn kind="main" disabled={!text.trim()} onClick={() => { onClose(); return send(text, say); }}>Send it</Btn>
    </Sheet>
  );
}
