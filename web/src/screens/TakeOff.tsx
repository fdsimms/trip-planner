import { useState } from "react";
import { shares } from "../../../shared/costs.ts";
import { amount, costsFor, othersPay, ownSums, whatElse, without, type Change } from "../../../shared/off.ts";
import { money } from "../../../shared/parts.ts";
import { nameOf, useTrip } from "../ctx.ts";
import { Btn, Head, Icon, type IconName, Nothing } from "../ui.tsx";
import { useUnsaved } from "../unsaved.ts";
import { leaveTo } from "../nav.ts";

const ICON: Record<Change["kind"], IconName> = { pet: "pet", room: "houses", car: "car", bring: "more", job: "check", book: "days", plan: "days", ticket: "file", cost: "houses", planned: "more" };

/**
 * For a planner: taking someone who isn't coming anymore off the trip. Each cost they have a part in is asked about by itself (the owner's choice,
 * 30 December 2026, over one answer for all of them), and starts as one they still pay for, so nothing changes that nobody tapped.
 */
export function TakeOff({ id }: { id?: string }) {
  const { trip, me, planner, today, act } = useTrip();
  const [out, setOut] = useState<string[]>([]);
  useUnsaved(out.length > 0);
  const T = `/t/${trip.id}`;
  const p = trip.people.find((x) => x.id === id);
  if (!planner || !p || p.id === me.id) return <Nothing title="There's nobody to take off here"><a className="btn" href={`#${T}/people`}>See who's coming</a></Nothing>;
  // Oldest first, as what they owe is added up for them.
  const costs = costsFor(trip.costs, p.id).reverse();
  const sums = ownSums(trip.costs.map((c) => (out.includes(c.id) ? without(c, p.id) : c)), p.id);
  const changes = whatElse(trip, p, today);
  return (
    <>
      <Head title={`Take ${p.name} off the trip`} back={`#${T}/people`} />
      <div className="stack narrow">
        {p.leaving != null && <div className="stack tight"><p>{p.name} isn't coming anymore{p.leaving ? ", and wrote this:" : "."}</p>{p.leaving && <p className="quote pre">{p.leaving}</p>}</div>}
        {costs.length > 0 && <section className="stack tight">
          <h2>What does {p.name} still pay for?</h2>
          <ul className="rows">{costs.map((c) => {
            const pays = !out.includes(c.id);
            return (
              <li key={c.id} className="stack tight">
                <div><b className="block">{c.title}</b><span className="soft">{c.paidBy === me.id ? "You" : nameOf(trip, c.paidBy)} {c.cents < 0 ? "got back" : "paid"} {money(Math.abs(c.cents), c.currency)}</span></div>
                <div className="choice" role="group" aria-label={c.title}>
                  <button type="button" aria-pressed={pays} onClick={() => setOut(out.filter((x) => x !== c.id))}>{p.name} {c.cents < 0 ? "gets" : "pays"} {amount(Math.abs(shares(c).get(p.id) ?? 0), c.currency)}</button>
                  <button type="button" aria-pressed={!pays} onClick={() => setOut([...out.filter((x) => x !== c.id), c.id])}>{p.name} doesn't</button>
                </div>
                {!pays && <p className="soft">{othersPay(c, p, me.id, (x) => nameOf(trip, x))}</p>}
              </li>
            );
          })}</ul>
        </section>}
        {sums.length > 0 && <div className="note" role="status">{sums.map((s) => (
          <dl key={s.currency} className="sums">
            <div><dt>{p.name}'s part</dt><dd>{money(s.part, s.currency)}</dd></div>
            {s.paid !== 0 && <div><dt>{s.paid > 0 ? `${p.name} already paid` : `${p.name} got back`}</dt><dd>{money(Math.abs(s.paid), s.currency)}</dd></div>}
            <div className="last"><dt>{p.name} {s.left < 0 ? "gets back" : "owes"}</dt><dd>{money(Math.abs(s.left), s.currency)}</dd></div>
          </dl>
        ))}</div>}
        {changes.length > 0 && <section className="stack tight"><h2>What else changes</h2><ul className="rows">{changes.map((c, i) => (
          <li key={i} className="line"><span className="dot"><Icon name={ICON[c.kind]} size={20} /></span><span className="grow"><b>{c.title}</b>{c.lines.map((l) => <span key={l} className="soft">{l}</span>)}</span></li>
        ))}</ul></section>}
        <div className="stack tight">
          <Btn kind="main" onClick={async () => { if (await act("POST", `/people/${p.id}/off`, { out }, `${p.name} is off the trip`)) leaveTo(`#${T}/people`); }}>Take {p.name} off the trip</Btn>
          <p className="soft">You can put {p.name} back later.</p>
          {p.leaving != null && <Btn kind="ghost" onClick={async () => { if (await act("PUT", "/leaving", { person: p.id, leaving: null }, "Saved")) leaveTo(`#${T}/people`); }}>{p.name} is coming after all</Btn>}
        </div>
      </div>
    </>
  );
}
