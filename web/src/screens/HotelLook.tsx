import { useState } from "react";
import { bothersOf, hotelAnswer, type Bother } from "../../../shared/hotel.ts";
import { hotelPage } from "../../../shared/facts.ts";
import { petsWith, theirPets } from "../../../shared/pets.ts";
import { wantsAt } from "../../../shared/wants.ts";
import { needsRate } from "../../../shared/spend.ts";
import { useRates } from "../rates.ts";
import { isAsked } from "../../../shared/asked.ts";
import { ANSWERS, partsFor, share, sleepers, staysHere } from "../../../shared/rules.ts";
import { same } from "../../../shared/edits.ts";
import { PARTS, type Answer, type Stay } from "../../../shared/types.ts";
import { mapOf, nameOf, useTrip } from "../ctx.ts";
import { Btn, Field, Nothing } from "../ui.tsx";
import { Asked, FactSet } from "../Facts.tsx";
import { Pictures, picturesOf } from "../Pictures.tsx";
import { AroundArt } from "../art.tsx";
import { SittingPets } from "../petArt.tsx";
import { goBack } from "../nav.ts";
import { useUnsaved } from "../unsaved.ts";

interface Draft { answer?: Answer; bothers: Bother[]; note: string; key: string }

/** A hotel on one page, with one answer after everything it's about (shared/hotel.ts). With `person`, a planner goes through it with somebody. */
export function HotelLook({ stay: s, person }: { stay: Stay; person?: string }) {
  const { trip, me, planner, today, act } = useTrip();
  const who = person ? trip.people.find((p) => p.id === person) : me, other = !!who && who.id !== me.id, name = other ? who.name : undefined;
  const { rates } = useRates(needsRate(wantsAt(who?.wants ?? null, s, trip.stops)?.spend, s.currency));
  const theirs = who && s.keysFor?.[who.id], key = (other ? s.wholeFor?.[who.id] : s.whole) ?? "";
  // What somebody answered themselves stays theirs, so a planner answers the rest.
  const parts = !who ? [] : other ? PARTS.filter((p) => theirs?.[p]) : partsFor(s, who.id);
  const all = s.answers.filter((a) => a.personId === who?.id), was = hotelAnswer(parts, all.filter((a) => other || !a.by)), forMe = other || was ? null : hotelAnswer(parts, all);
  const [typed, setDraft] = useState<Draft | null>(null);
  // Something on the page is different since they picked, so they pick again. What they typed stays.
  const moved = !!typed?.answer && typed.key !== key;
  const d: Draft = typed ? { ...typed, answer: moved ? undefined : typed.answer } : { answer: was?.answer, bothers: was?.bothers ?? [], note: was?.note ?? "", key };
  const [asked, setAsked] = useState(false), [sending, setSending] = useState(false);
  useUnsaved(!!typed && (typed.answer !== "works") && !same([typed.answer, typed.bothers, typed.note], [was?.answer, was?.bothers ?? [], was?.note ?? ""]));
  const back = `#/t/${trip.id}/house/${s.id}`;
  const top = <header className="looktop"><div><b>{s.title}</b><a href={back} data-back>Close</a></div></header>;
  if (!who || !isAsked(who) || (other && !planner)) return <>{top}<Nothing title="There's nothing to answer here" /></>;
  if (!staysHere(s, who)) return <>{top}<Nothing title={other ? `${who.name} isn't staying here` : "You aren't staying here"}><p>There's nothing to answer.</p></Nothing></>;
  if (!parts.length) return <>{top}<Nothing title={s.shown ? `${who.name} has answered` : "Only planners see this place"}>{!s.shown && <p>Show it to everyone first.</p>}</Nothing></>;

  const room = s.rooms.find((r) => r.people.includes(who.id)) ?? null;
  const page = hotelPage(s, { room, wants: wantsAt(who.wants, s, trip.stops), mine: share(s, trip.people, who.id), pets: theirPets(trip.pets, sleepers(s, trip.people), who.id, name), today, rates, name }, who.id);
  const place = s.address ? `${s.title}, ${s.address}` : s.lat != null ? `${s.lat},${s.lng}` : "";
  const change = (next: Partial<Draft>) => { setAsked(false); setDraft({ ...d, ...next, key }); };
  const send = async (now: Draft, done: string) => {
    setSending(true);
    const ok = await act("PUT", `/stays/${s.id}/answers`, { whole: true, answer: now.answer, bothers: now.bothers, note: now.note, key: now.key, ...(other ? { person: who.id } : {}) }, done);
    setSending(false);
    if (ok) goBack(back);
    return ok;
  };
  // It's all there is to say, so it goes at once and they're back where they were.
  const works = async () => { const before = typed, now: Draft = { answer: "works", bothers: [], note: "", key }; setDraft(now); if (!(await send(now, `Saved. It works for ${name ?? "you"}.`))) setDraft(before); };
  const open = bothersOf(parts), picked = d.bothers.filter((b) => open.some((x) => x.key === b));
  const sendWhy = async () => {
    if (!picked.length) { setAsked(true); return; }
    await send({ ...d, bothers: picked }, "Saved");
  };
  return (
    <>
      {top}
      <div className="look">
        <Pictures stay={s} pics={picturesOf(s, ["road", "above", "listing", "room", "stairs", "nearby"], room?.id)}><figure className="frame"><AroundArt around={s.around} scene={trip.scene}><SittingPets pets={petsWith(trip.pets, [who])} /></AroundArt></figure></Pictures>
        <div className="lookside">
          {other && <p className="note"><b>You're answering for {who.name}.</b> Show {who.name} the page, or read this out.</p>}
          <h1>{other ? `Does this hotel work for ${who.name}?` : "Does this hotel work for you?"}</h1>
          <Asked rows={page.asked} name={name} />
          {page.sections.map((x) => <FactSet key={x.title} byName={other} title={x.title} rows={x.rows} notes={x.notes}>{x.part === "around" && place && <a className="btn small" href={mapOf(place)} target="_blank" rel="noreferrer">See it on a map</a>}</FactSet>)}
          <div className="answer">
            {moved && <p className="note off"><b>Something on this page just changed.</b> Take another look, then answer again.</p>}
            {forMe && !d.answer && <p className="soft">{nameOf(trip, all.find((a) => a.by)?.by ?? null)} answered “{ANSWERS[forMe.answer]}” for you.</p>}
            <div className="choice big">
              <button type="button" disabled={sending} aria-pressed={d.answer === "works"} onClick={works}>{other ? "Works" : ANSWERS.works}</button>
              {(["unsure", "no"] as const).map((a) => <button type="button" key={a} disabled={sending} aria-pressed={d.answer === a} onClick={() => change({ answer: a })}>{ANSWERS[a]}</button>)}
            </div>
            {(d.answer === "unsure" || d.answer === "no") && <>
              <div className="field" role="group" aria-label={`What bothers ${name ?? "you"}?`}><span className="label">What bothers {name ?? "you"}?</span>
                <div className="choice wrap">{open.map((x) => <button type="button" key={x.key} aria-pressed={picked.includes(x.key)} onClick={() => change({ bothers: picked.includes(x.key) ? picked.filter((b) => b !== x.key) : [...picked, x.key] })}>{x.label}</button>)}</div>
                {asked && <p className="note off" role="alert">Pick at least one, so whoever is planning knows what to change.</p>}</div>
              <Field label="Anything else?" optional area maxLength={400} value={d.note} onChange={(e) => change({ note: e.target.value })} placeholder="e.g. more than I want to spend" />
              <Btn kind="main" onClick={sendWhy}>Send it</Btn>
            </>}
          </div>
        </div>
      </div>
    </>
  );
}
