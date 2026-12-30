import { useState } from "react";
import type { Person, Wants } from "../../../shared/types.ts";
import { TheirDays, daysText } from "../TheirDays.tsx";
import { send, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { Face, PAINT_NAMES, PAINTS } from "../art.tsx";
import { RemindSheet } from "../Remind.tsx";
import { isWaiting, waitingLines, waitingOn } from "../../../shared/remind.ts";
import { WANTS_TEXT } from "./WantsPage.tsx";

export const linkFor = (token: string) => `${location.origin}/#/p/${token}`;
const wantsLines = (w: Wants) => [["Around the place", WANTS_TEXT.around[w.around]], ["Other houses", WANTS_TEXT.neighbors[w.neighbors]], ["Stairs", WANTS_TEXT.stairs[w.stairs]], ["Shower", WANTS_TEXT.shower[w.shower]]];

export function People() {
  const { trip, me, planner, act, say, today } = useTrip();
  const [reminding, setReminding] = useState<Person | null>(null);
  const [name, setName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const shown = trip.people.find((p) => p.id === open);
  const invite = (p: Person) => send(`Hi ${p.name}! Here's our ${trip.title} trip. This link is just for you, and works on your phone and computer: ${linkFor(p.token!)}`, say);
  return (
    <>
      <Head title="Who's coming" back={`#/t/${trip.id}/more`} />
      <div className="stack narrow">
        <ul className="rows">{trip.people.map((p) => (
          <li key={p.id} className="line"><Face person={p} size={44} />
            <span className="grow"><b>{p.name}{p.id === me.id ? " (you)" : ""}</b>{p.planner && <span className="soft">Planning the trip</span>}{daysText(trip, p) && <span className="soft">{daysText(trip, p)}</span>}{planner && !p.joined && <span className="soft">Hasn't opened the trip</span>}{planner && p.joined && p.id !== me.id && waitingLines(waitingOn(trip, p, today)).map((l) => <span key={l} className="soft">{l}</span>)}</span>
            {planner && p.id !== me.id && (!p.joined ? <Btn kind="small dark" onClick={() => invite(p)}>Send link</Btn> : isWaiting(waitingOn(trip, p, today)) && <Btn kind="small" onClick={() => setReminding(p)}>Remind</Btn>)}
            {(planner || p.id === me.id) && <button type="button" className="round" aria-label={`Change ${p.name}`} onClick={() => setOpen(p.id)}><Icon name="next" /></button>}
          </li>))}</ul>
        {planner && <>
          <form className="addrow" onSubmit={async (e) => { e.preventDefault(); if (await act("POST", "/people", { name })) setName(""); }}><Field label="Add someone" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sam" /><Btn type="submit" kind="dark">Add</Btn></form>
          <section className="stack tight"><h2>One link for a group text</h2><p>Whoever opens it picks their name. Their own link is easier for anyone who isn't used to apps.</p><Btn onClick={() => send(`Here's our ${trip.title} trip. Open this and pick your name: ${location.origin}/#/g/${trip.token}`, say)}>Send the group link</Btn></section>
        </>}
      </div>
      {reminding && <RemindSheet person={reminding} link={linkFor(reminding.token!)} onClose={() => setReminding(null)} />}
      {shown && <PersonSheet person={shown} invite={() => invite(shown)} onClose={() => setOpen(null)} />}
    </>
  );
}

function PersonSheet({ person: p, invite, onClose }: { person: Person; invite: () => unknown; onClose: () => void }) {
  const { trip, me, planner, act, say } = useTrip();
  const [name, setName] = useState(p.name);
  const mine = p.id === me.id;
  return (
    <Sheet title={mine ? "You" : p.name} unsaved={name.trim() !== p.name} onClose={onClose}>
      <div className="paints" role="group" aria-label="Color">{PAINTS.map((_, i) => <button type="button" key={i} aria-label={PAINT_NAMES[i]} aria-pressed={p.color === i} onClick={() => act("PATCH", `/people/${p.id}`, { color: i })}><Face person={{ color: i, name }} size={44} /></button>)}</div>
      <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
      <Btn kind="main" disabled={name.trim() === p.name} onClick={() => act("PATCH", `/people/${p.id}`, { name }, "Saved")}>Save the name</Btn>
      {trip.startsOn && trip.endsOn && <TheirDays person={p} from={trip.startsOn} to={trip.endsOn} />}
      {planner && !mine && (p.wants ? <section><h3>What they want in a place to stay</h3><dl>{wantsLines(p.wants).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>{p.wants.more && <p className="quote">{p.wants.more}</p>}</section> : <p className="soft">They haven't said what they want in a place to stay.</p>)}
      {planner && !mine && p.joined && <p className="soft">{p.email ? `Signs in with ${p.email}` : "Hasn't added an email. Their link is how they get in."}</p>}
      {planner && mine && !p.email && <section className="stack tight"><h3>Your link</h3><p>Open it on your other phone or computer. Anyone with it can change the trip, so don't share it.</p><Btn onClick={() => send(linkFor(p.token!), say)}>Copy my link</Btn></section>}
      {planner && !mine && <Btn onClick={invite}>Send {p.name} their link</Btn>}
      {planner && !mine && <Choice label="Can they change the plan?" value={p.planner ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes, like you"]]} onChange={(v) => act("PATCH", `/people/${p.id}`, { planner: v === "yes" })} />}
      {planner && <Remove label="Make a new link" sure={mine ? "Your old link will stop working, and your other phones and computers will be signed out." : `${p.name}'s old link will stop working, and they'll be signed out until you send the new one.${p.email ? " Their email comes off too, and goes back on if they're signed in when they open it." : ""}`} onRemove={() => act("POST", `/people/${p.id}/link`, {}, "The old link doesn't work anymore")} />}
      {planner && !mine && <Remove label="Take them off the trip" sure={`Take ${p.name} off? Their answers go too.`} onRemove={async () => { if (await act("DELETE", `/people/${p.id}`, undefined, "Taken off")) onClose(); }} />}
    </Sheet>
  );
}
