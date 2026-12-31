import { useState } from "react";
import type { Cant } from "../../shared/types.ts";
import { names, useTrip } from "./ctx.ts";
import { Btn, Field, Sheet } from "./ui.tsx";
import { Who } from "./Who.tsx";

/** Who said they can't do something they were down for, and why. Only planners are sent it. */
export const CantLine = ({ cant: c }: { cant: Cant }) => <span className="soft"><Who id={c.personId} /> {c.note ? `can't: “${c.note}”` : "can't do it"}</span>;

/** Whoever would hear that this person can't: everyone planning the trip but them. */
export const useOthersPlanning = () => { const { trip } = useTrip(); return trip.people.filter((p) => p.planner && p.id !== trip.me).map((p) => p.name); };

/** Saying they can't do something they were down for, with their reason if they want to give one. */
export function CantSheet({ title, onSay, onClose }: { title: string; onSay: (why: string) => Promise<unknown>; onClose: () => void }) {
  const [why, setWhy] = useState("");
  const them = useOthersPlanning(), few = them.length < 3;
  return (
    <Sheet title={title} unsaved={!!why.trim()} onClose={onClose}>
      <p>{few ? names(them) : "Everyone planning the trip"} will see that somebody else has to do it.</p>
      <Field label="Your reason" optional maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. I'm away until June 3" />
      <Btn kind="main" onClick={() => onSay(why)}>Tell {few ? names(them) : "them"}</Btn>
    </Sheet>
  );
}
