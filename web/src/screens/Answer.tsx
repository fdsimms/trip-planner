import { Who } from "../Who.tsx";
import { useState } from "react";
import { same } from "../../../shared/edits.ts";
import { isSaid, maxOf } from "../../../shared/spend.ts";
import type { Person, Spend, Wants } from "../../../shared/types.ts";
import { isAsked, usesApp } from "../../../shared/asked.ts";
import { choosingPlaces, standing, stillAsked } from "../../../shared/rules.ts";
import { isOver } from "../../../shared/when.ts";
import { isHotel } from "../../../shared/hotel.ts";
import { AnsweredFor, Ballot, DateCards } from "../Answers.tsx";
import { useTrip } from "../ctx.ts";
import { Btn, Head, Icon, Nothing } from "../ui.tsx";
import { useUnsaved } from "../unsaved.ts";
import { SpendChoice } from "../SpendChoice.tsx";
import { WANTS_LEFT, WantsChoices } from "./WantsPage.tsx";
import { StopRows } from "../StopWants.tsx";

/**
 * Everything someone hasn't answered themselves, for a planner who asks them in person or on the phone. One page for each person: the owner's
 * choice, 30 December 2026, over answering for them on each screen. Whatever is tapped is saved at once.
 */
export function AnswerFor({ id }: { id?: string }) {
  const { trip, me, planner, act, today } = useTrip();
  const T = `#/t/${trip.id}`;
  const p = trip.people.find((x) => x.id === id);
  if (!planner || !p || p.id === me.id || !isAsked(p)) return <Nothing title="There's nothing to answer here"><a className="btn" href={`${T}/people`}>See who's coming</a></Nothing>;
  const over = isOver(trip, today);
  // Another planner may have asked them already.
  const elsewhere = <A extends { personId: string; by?: string | null }>(given: A[]) => given.filter((a) => a.personId === p.id && a.by !== me.id);
  const dates = !over && trip.dates.asking ? trip.dates.choices.filter((c) => !c.answers.some((a) => a.personId === p.id && !a.by)) : [];
  const questions = over ? [] : trip.questions.filter((q) => q.settled == null && !q.said?.some((s) => s.personId === p.id && !s.by));
  const wants = !over && !(p.wants && !p.wantsBy);
  // They said the rest themselves, before this was part of it.
  const spend = !over && !wants && choosingPlaces(trip) && (!p.wants!.spend || !!p.wants!.spendBy);
  const places = over ? [] : trip.stays.filter((s) => s.keysFor?.[p.id] && stillAsked(s, { startsOn: trip.startsOn, today }));
  const things = over ? [] : trip.packing.filter((x) => !x.mine && !x.buy && !x.everyone && (!x.broughtBy || x.broughtBy === p.id));
  const none = !dates.length && !questions.length && !wants && !spend && !places.length;
  return (
    <>
      <Head title={`Answer for ${p.name}`} back={`${T}/people`} />
      <div className="stack narrow">
        {none ? <p className="note good"><b>{over ? "The trip is over." : `${p.name} has answered everything.`}</b></p>
          : <div className="stack tight"><p>Ask {p.name}, then tap the answers. Everyone can see that you answered for {p.name}.</p>{usesApp(p) && <p>{p.name} still gets asked, and {p.name}'s own answers replace yours.</p>}</div>}
        {dates.length > 0 && <section className="stack tight"><h2>Which dates work?</h2><DateCards person={p} choices={dates} heading="h3" /><AnsweredFor given={elsewhere(dates.flatMap((c) => c.answers))} /></section>}
        {questions.map((q) => <section key={q.id} className="stack tight"><h2>{q.title}</h2>
          <Ballot label={q.title} options={q.options.map((text) => ({ text }))} picked={q.said?.find((s) => s.personId === p.id)?.option ?? null} onPick={(option) => act("PUT", `/questions/${q.id}/vote`, { option, person: p.id })} />
          <AnsweredFor given={elsewhere(q.said ?? [])} /></section>)}
        {wants && <WhatTheyWant person={p} />}
        {spend && <WhatTheyCanSpend person={p} />}
        {places.length > 0 && <section><h2>Which places work?</h2><ul className="rows">{places.map((s) => {
          const left = standing(s, p).left.length;
          return <li key={s.id}><a className="line" href={`${T}/look/${s.id}/${p.id}`}><span className="grow"><b>{s.title}</b><span className="soft">{isHotel(s) ? (left ? "No answer" : "Look again, or change the answer") : left ? `${left} ${left === 1 ? "part" : "parts"} to go through` : "Look again, or change an answer"}</span></span><Icon name="next" /></a></li>;
        })}</ul></section>}
        {things.length > 0 && <section><h2>Is {p.name} bringing any of these?</h2><ul className="rows">{things.map((x) => (
          <li key={x.id} className="line"><span className="grow"><b>{x.title}</b>{x.broughtBy && <span className="soft"><Who id={p.id} /> is bringing this</span>}</span>{x.broughtBy ? <Btn kind="small ghost" onClick={() => act("PATCH", `/packing/${x.id}`, { bring: false, person: p.id })}>No</Btn> : <Btn kind="small" onClick={() => act("PATCH", `/packing/${x.id}`, { bring: true, person: p.id })}>Yes</Btn>}</li>
        ))}</ul></section>}
        <a className="btn main" href={`${T}/people`}>Done</a>
      </div>
    </>
  );
}

const ANYTHING = { around: "either", neighbors: "fine", stairs: "fine", shower: "fine" } as const;
/** An amount that's typed and isn't saved. It has a button, where everything else is saved as soon as it's tapped. */
const isTyped = (spend: Spend | undefined, saved: Spend | undefined) => !!maxOf(spend) && isSaid(spend) && !same(spend, saved);
/** It's one answer, so it's saved once all five are picked. */
function WhatTheyWant({ person: p }: { person: Person }) {
  const { act } = useTrip();
  const [w, setW] = useState<Partial<Wants>>(p.wants ?? {});
  const count = (of: Partial<Wants>) => WANTS_LEFT(of, !!p.wants), left = count(w), some = left > 0 && left < 5;
  const typed = isTyped(w.spend, p.wants?.spend), ready = typed && !left;
  useUnsaved(some || typed);
  const set = (now: Partial<Wants>) => {
    setW(now);
    if (!isTyped(now.spend, w.spend)) save(now);
  };
  const save = (now: Partial<Wants>) => {
    if (!count(now)) void act("PATCH", `/people/${p.id}`, { wants: { ...now, at: now.at ?? {}, more: p.wants?.more ?? "" } }, "Saved").then((ok) => { if (!ok) setW(p.wants ?? {}); });
  };
  return (
    <section className="stack">
      <h2>What does {p.name} want in a place to stay?</h2>
      {/* Not what they can spend, which nobody means by it. */}
      <Btn onClick={() => set({ ...ANYTHING, at: {}, ...(w.spend ? { spend: w.spend } : {}) })}>Anything is fine</Btn>
      <WantsChoices w={w} person={p} onChange={set} />
      {left === 0 && <StopRows person={p} w={w} onChange={set} />}
      {ready && <Btn kind="dark" onClick={() => save(w)}>Save</Btn>}
      {some && <p className="soft" role="status">{left === 1 && maxOf(w.spend) ? "Type an amount, and then you can save it." : `${left} more to pick, and then it's saved.`}</p>}
    </section>
  );
}

function WhatTheyCanSpend({ person: p }: { person: Person }) {
  const { act } = useTrip();
  const saved = p.wants!.spend, [spend, setSpend] = useState(saved), typed = isTyped(spend, saved);
  useUnsaved(typed);
  const save = (now: Spend) => void act("PATCH", `/people/${p.id}`, { spend: now }, "Saved").then((ok) => { if (!ok) setSpend(saved); });
  return (
    <section className="stack">
      <h2>What can {p.name} spend on places to stay?</h2>
      <SpendChoice asked spend={spend} person={p} onChange={(now) => { setSpend(now); if (!maxOf(now)) save(now); }} />
      {typed && <Btn kind="dark" onClick={() => save(spend!)}>Save</Btn>}
    </section>
  );
}
