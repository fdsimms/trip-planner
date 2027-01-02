import { settled } from "../settled.ts";
import { useState } from "react";
import { datesLeft, isOver } from "../../../shared/when.ts";
import { nobodyDoes } from "../../../shared/jobs.ts";
import { myQuestions } from "../../../shared/asked.ts";
import { money } from "../../../shared/parts.ts";
import { datesText, useTrip } from "../ctx.ts";
import { Btn, Field, Head } from "../ui.tsx";
import { useUnsaved } from "../unsaved.ts";
import { Face } from "../art.tsx";
import { LineLink } from "../Lines.tsx";
import { entriesOf } from "../ChangeRow.tsx";

// The faces that fit across a small phone. Past this, the last circle says how many more.
const FACES = 7;

export function More() {
  const { trip, me, planner, today, there } = useTrip();
  const T = `#/t/${trip.id}`;
  const open = myQuestions(trip).length;
  const needed = trip.packing.filter((p) => !p.mine && !p.buy && !p.everyone && !p.broughtBy).length;
  const undone = isOver(trip, today) ? 0 : (trip.jobs ?? []).filter(nobodyDoes).length;
  const settling = settled(trip), mine = settling.owes.filter(settling.mine);
  // Dates being asked about are a reason for the dot on the More tab, so they get a row here that says so.
  const asked = !!trip.startsOn && datesLeft(trip, me).length > 0;
  const fresh = entriesOf(trip, trip.changes ?? [], trip.news ?? [], there.day).length;
  const rows: { page: string; name: string; note?: string | string[]; yours?: boolean }[] = [
    ...(asked ? [{ page: "dates", name: "Trip dates", note: "Say which dates work for you", yours: true }] : []),
    { page: "questions", name: "Questions", note: open ? `${open} waiting for you` : "", yours: open > 0 },
    { page: "packing", name: "Lists", note: needed || undone ? [needed ? `${needed} ${needed === 1 ? "thing" : "things"} nobody is bringing yet` : "", undone ? `${undone} ${undone === 1 ? "job" : "jobs"} nobody is doing yet` : ""].filter(Boolean) : "To bring, to buy, jobs and souvenirs" },
    { page: "costs", name: "Costs", note: mine.length === 1 ? (mine[0].from === me.id ? `You owe ${money(mine[0].cents, mine[0].currency)}` : `You're owed ${money(mine[0].cents, mine[0].currency)}`) : mine.length ? "Not even yet" : "" },
    { page: "notes", name: "Good to know" },
    { page: "changes", name: "What changed", note: fresh ? `${fresh} new since you last looked` : "" },
    ...(trip.sendsIn ? [{ page: "send", name: "Send things in", note: trip.sent?.length ? `${trip.sent.length} waiting` : "Forward a booking or a screenshot" }] : []),
    // Planners have the dates in Trip settings. Everyone else has no settings, so theirs stay here.
    ...(!planner && !asked ? [{ page: "dates", name: "Trip dates", note: datesText(trip) }] : []),
  ];
  const count = trip.people.length;
  const shown = count > FACES ? trip.people.slice(0, FACES - 1) : trip.people;
  return (
    <>
      <Head title="More"><a className="me" href={`${T}/you`} aria-label={`You, ${me.name}`}><Face person={me} size={44} /></a></Head>
      <div className="stack narrow">
        <a className="crew" href={`${T}/people`}>
          <span aria-hidden="true">{shown.map((p) => <Face key={p.id} person={p} size={44} />)}{count > shown.length && <i>+{count - shown.length}</i>}</span>
          <b>{count === 1 ? "Just you so far" : `${count} people are coming`}</b>
        </a>
        <ul className="rows">{rows.map((r) => <li key={r.page} className={r.yours ? "yours" : undefined}><LineLink href={`${T}/${r.page}`} name={r.name} note={r.note} /></li>)}</ul>
        {planner && <ul className="rows"><li><LineLink href={`${T}/settings`} name="Trip settings" note="Name, cover, dates, stops, currencies" /></li></ul>}
        <a href="#/">See all your trips</a>
      </div>
    </>
  );
}

/** Whatever doesn't belong to a day: phone numbers, where the photos go, what to do if the car breaks down. */
export function Notes() {
  const { trip, planner, act } = useTrip();
  const [text, setText] = useState<string | null>(null);
  // What was there when they started, so lines somebody else adds meanwhile are kept.
  const [was, setWas] = useState("");
  useUnsaved(text != null && text !== was);
  const linked = trip.notes.split(/(https?:\/\/[^\s]+)/).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noreferrer">{t}</a> : t));
  return (
    <>
      <Head title="Good to know" back={`#/t/${trip.id}/more`} />
      <div className="stack narrow">
        {text != null ? <><Field label="What should everyone be able to look up?" area maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={"e.g. Rental car help: 555-0100\nShared photo album: https://..."} /><Btn kind="main" onClick={async () => { if (await act("PATCH", "", { notes: text, was: { notes: was } }, "Saved")) setText(null); }}>Save</Btn></>
          : <>{trip.notes ? <p className="pre">{linked}</p> : <p>{planner ? "Phone numbers, the photo album, what to do if the car breaks down. It works without a signal." : "Nothing here yet."}</p>}{planner && <Btn onClick={() => { setText(trip.notes); setWas(trip.notes); }}>{trip.notes ? "Change this" : "Add something"}</Btn>}</>}
      </div>
    </>
  );
}
