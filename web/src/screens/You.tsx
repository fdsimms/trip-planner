import { useState } from "react";
import type { TripView } from "../../../shared/types.ts";
import { isOver } from "../../../shared/when.ts";
import { names, useTrip } from "../ctx.ts";
import { Btn, Field, Head, Sheet } from "../ui.tsx";
import { Face } from "../art.tsx";
import { LineButton, LineLink } from "../Lines.tsx";
import { pushState, thisOne } from "../push.ts";
import { MyNumberSheet } from "../Calling.tsx";
import { newAbout, useSawNews } from "../NewNews.tsx";
import { leaveTo } from "../nav.ts";

/** Under More, behind your initial: what's about you and nobody else. `first` is what opens with it: "phone" from what's new on Home. */
export function You({ first }: { first?: string }) {
  const { trip, me, planner, act, today } = useTrip();
  const [switching, setSwitching] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [numbering, setNumbering] = useState(first === "phone");
  useSawNews(newAbout(trip, "phone"));
  const planners = plannersFor(trip);
  const T = `#/t/${trip.id}`;
  const others = trip.people.filter((p) => p.id !== me.id && !p.planner);
  return (
    <>
      <Head title="You" back={`${T}/more`} />
      <div className="stack narrow">
        <div className="line"><Face person={me} size={56} /><span className="grow">You're <b>{me.name}</b></span>{!planner && others.length > 0 && <Btn kind="small" onClick={() => setSwitching(true)}>Not you?</Btn>}</div>
        {me.leaving != null && <div className="note"><b>You told {planners} you're not coming anymore.</b>{me.leaving && <p className="quote pre">{me.leaving}</p>}<p>You're still on the trip until you're taken off.</p><Btn kind="small dark" onClick={() => act("PUT", "/leaving", { leaving: null }, `Saved. ${planners[0].toUpperCase()}${planners.slice(1)} can see you're coming`)}>I'm coming after all</Btn></div>}
        <ul className="rows">
          <li><LineLink href={`${T}/wants`} name="What you want in a place to stay" note={me.wants ? "" : "Say what you want"} /></li>
          {pushState(trip) !== "none" && <li><LineLink href={`${T}/notifications`} name="Notifications" note={`${pushState(trip) === "on" ? "On for" : "Off on"} this ${thisOne()}`} /></li>}
          {me.phone !== undefined && <li><LineButton onClick={() => setNumbering(true)} name="Your phone number" note={me.phone || "Add it so the others can reach you"} /></li>}
          <li><LineLink href={`${T}/email`} name="Your email" note={me.email ?? "Add it to get back in from any phone"} /></li>
          <li><LineLink href={`${T}/claude`} name="Use it from Claude" /></li>
          {me.leaving == null && planners && !isOver(trip, today) && <li><LineButton onClick={() => setLeaving(true)} name="Not coming anymore?" /></li>}
        </ul>
      </div>
      {numbering && <MyNumberSheet onClose={() => { setNumbering(false); if (first) leaveTo(`${T}/you`); }} />}
      {leaving && <Leaving planners={planners} onClose={() => setLeaving(false)} />}
      {switching && <Sheet title="Who's using this?" unsaved={false} onClose={() => setSwitching(false)}><div className="who">{others.map((p) => <Btn key={p.id} onClick={async () => { if (await act("POST", "/switch", { personId: p.id })) { setSwitching(false); location.hash = T; } }}><Face person={p} size={44} />{p.name}</Btn>)}</div></Sheet>}
    </>
  );
}

/** Whoever else plans the trip, who can take you off it. "" when nobody else does. */
function plannersFor(trip: TripView): string {
  const all = trip.people.filter((p) => p.planner && p.id !== trip.me).map((p) => p.name);
  return all.length > 2 ? "the planners" : names(all);
}

/** Telling the planners. They take you off the trip and settle the costs (the owner's choice, 30 December 2026, over only planners starting it). */
function Leaving({ planners, onClose }: { planners: string; onClose: () => void }) {
  const { act } = useTrip();
  const [note, setNote] = useState("");
  return (
    <Sheet title="Not coming anymore?" unsaved={!!note.trim()} onClose={onClose}>
      <p>{planners[0].toUpperCase()}{planners.slice(1)} will take you off the trip and work out the costs.</p>
      <Field label={`Tell ${planners} more`} optional area maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I'll still pay for my ticket" />
      <Btn kind="main" onClick={async () => { if (await act("PUT", "/leaving", { leaving: note }, `You told ${planners}`)) onClose(); }}>Tell {planners} I'm not coming</Btn>
    </Sheet>
  );
}
