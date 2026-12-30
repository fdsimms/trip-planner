import { useCallback, useEffect, useState } from "react";
import { affects, type AllChanges, type Change, fold } from "../../../shared/changes.ts";
import { agoText, dayHeading, dayOf, groupLines, groupText } from "../../../shared/changeWords.ts";
import { api } from "../api.ts";
import { ChangeRow, entriesOf } from "../ChangeRow.tsx";
import { MessageSheet } from "../Remind.tsx";
import { nameOf, useTrip } from "../ctx.ts";
import { Btn, Choice, Head, Nothing } from "../ui.tsx";
import { ItemSheet } from "./Days.tsx";

/**
 * Every change there's been, by day. Someone who isn't planning the trip starts with the ones that affect them, and everything else is a tap away (the
 * owner's choice, 30 December 2026). A planner gets all of them, what they changed too, and can send the group a text about them.
 */
export function Changes() {
  const { trip, me, planner, there, act } = useTrip();
  const [all, setAll] = useState<AllChanges | null>(null);
  const [failed, setFailed] = useState("");
  const [which, setWhich] = useState<"mine" | "all">(planner ? "all" : "mine");
  const [open, setOpen] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const load = useCallback(() => api<AllChanges>("GET", `/trips/${trip.id}/changes`).then((a) => { setAll(a); setFailed(""); }, (e: Error) => setFailed(e.message)), [trip.id]);
  // Again whenever the trip itself has been read again.
  useEffect(() => { void load(); }, [load, trip]);
  const back = `#/t/${trip.id}/more`;
  if (!all) return <><Head title="What changed" back={back} />{failed ? <Nothing title="Couldn't open this page"><p>{failed}</p><Btn onClick={load}>Try again</Btn></Nothing> : <div className="ghosts" aria-busy="true" aria-label="Loading"><i /><i /><i /></div>}</>;

  const forThem = (c: Change) => c.by !== me.id && affects(c, me.id, trip);
  const news = planner ? all.news : [];
  const days = [...new Set([...all.changes, ...news].map((x) => dayOf(x.at)))].sort().reverse();
  const byDay = days.map((day) => {
    const here = fold(all.changes.filter((c) => dayOf(c.at) === day)).filter((c) => which === "all" || forThem(c));
    return { day, entries: entriesOf(trip, here, news.filter((n) => dayOf(n.at) === day), there.day) };
  }).filter((d) => d.entries.length);
  const lines = planner ? groupLines(trip, all.changes, all.told, there.day) : [];
  const upTo = all.changes.at(-1)?.at;
  const told = all.told && `${all.told.by === me.id ? "You" : nameOf(trip, all.told.by)} sent the group a text ${agoText(all.told.at, there.day)}.`;
  const item = trip.items.find((i) => i.id === open);
  return (
    <>
      <Head title="What changed" back={back} />
      <div className="stack narrow">
        {lines.length > 0 && <Btn onClick={() => setSending(true)}>Send this to the group</Btn>}
        {told && <p className="soft">{told}{!lines.length && " Nothing that's for everyone has changed since."}</p>}
        {!planner && <Choice value={which} options={[["mine", "For you"], ["all", "Everything"]]} onChange={setWhich} />}
        {byDay.map(({ day, entries }) => <section key={day}><h2>{dayHeading(day, there.day)}</h2><ul className="rows">{entries.map((e) => <ChangeRow key={e.key} entry={e} onItem={setOpen} />)}</ul></section>)}
        {!byDay.length && (which === "mine" && all.changes.length
          ? <Nothing title="Nothing that affects you has changed"><p>Press Everything to see what has.</p></Nothing>
          : <Nothing title="Nothing has changed yet"><p>When someone changes the plan, a place, a room or a cost, you'll see it here, with what it was before.</p></Nothing>)}
      </div>
      {sending && <MessageSheet title="Send what changed" text={groupText(lines, `${location.origin}/#/g/${trip.token}`)} hint="Change anything you like. You choose how to send it, such as a group text."
        onSent={() => act("PUT", "/changes/told", { upTo })} onClose={() => setSending(false)} />}
      {item && <ItemSheet item={item} onClose={() => setOpen(null)} />}
    </>
  );
}
