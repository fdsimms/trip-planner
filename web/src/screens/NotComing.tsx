import { useState } from "react";
import type { Owes } from "../../../shared/costs.ts";
import { amount, ownLines, type OwnLine } from "../../../shared/off.ts";
import { money } from "../../../shared/parts.ts";
import { nameOf, useTrip } from "../ctx.ts";
import { Banner } from "../art.tsx";
import { MyPaySheet, PaySheet } from "../Pay.tsx";
import { Btn } from "../ui.tsx";

/** All that someone who isn't coming anymore sees of the trip: what they owe or are owed, how it adds up, and how to come after all. */
export function NotComing() {
  const { trip, me } = useTrip();
  const [paying, setPaying] = useState<Owes | null>(null);
  const [mineOpen, setMineOpen] = useState(false);
  // The server sends no costs here, so any there are were marked as paid with no signal, and haven't been sent.
  const lines = [...trip.notComing!.lines, ...ownLines(trip.costs, me.id)];
  const owes = trip.notComing!.owes.filter((o) => !trip.costs.some((c) => c.paidBy === o.from && c.split[0] === o.to && c.currency === o.currency));
  const [mine, theirs] = [owes.filter((o) => o.from === me.id), owes.filter((o) => o.to === me.id)];
  const planners = trip.people.filter((p) => p.planner).map((p) => p.name);
  const words = (l: OwnLine) => ({ part: l.title, paid: l.cents > 0 ? `${l.title}, money you got back` : `${l.title} you paid for`, back: `You paid ${nameOf(trip, l.who)} back`, got: `${nameOf(trip, l.who)} paid you back` })[l.kind];
  return (
    <>
      <Banner scene={trip.scene} />
      <div className="stack narrow">
        <div className="stack tight"><h1>{trip.title}</h1><p>You're not coming on this trip.</p></div>
        {mine.map((o) => <div key={o.to + o.currency} className="call"><h2>You owe {nameOf(trip, o.to)} {money(o.cents, o.currency)}</h2><p>Once you've paid, mark it so everyone knows.</p><Btn kind="dark" onClick={() => setPaying(o)}>Pay {nameOf(trip, o.to)}</Btn></div>)}
        {theirs.map((o) => <Owed key={o.from + o.currency} owes={o} />)}
        {theirs.length > 0 && <Btn onClick={() => setMineOpen(true)}>How people can pay you</Btn>}
        {lines.length > 0 && <section className="stack tight"><h2>How it adds up</h2><div className="note">{[...new Set(lines.map((l) => l.currency))].map((currency) => {
          const left = owes.filter((o) => o.currency === currency);
          return (
            <dl key={currency} className="sums">
              {lines.filter((l) => l.currency === currency).map((l, i) => <div key={i}><dt>{words(l)}</dt><dd>{l.cents < 0 ? "−" : ""}{amount(Math.abs(l.cents), currency)}</dd></div>)}
              {left.map((o) => <div key={o.from + o.to} className="last"><dt>{o.from === me.id ? `You owe ${nameOf(trip, o.to)}` : `${nameOf(trip, o.from)} owes you`}</dt><dd>{money(o.cents, currency)}</dd></div>)}
              {!left.length && <div className="last"><dt>Left to pay</dt><dd>{money(0, currency)}</dd></div>}
            </dl>
          );
        })}</div></section>}
        <div className="note"><b>Can you come after all?</b><p>Ask {planners.length > 2 ? "whoever is planning it" : planners.join(" or ")} to put you back on the trip.</p></div>
      </div>
      {paying && <PaySheet owes={paying} onClose={() => setPaying(null)} />}
      {mineOpen && <MyPaySheet onClose={() => setMineOpen(false)} />}
    </>
  );
}

function Owed({ owes: o }: { owes: Owes }) {
  const { trip, act } = useTrip();
  const [asking, setAsking] = useState(false);
  const name = nameOf(trip, o.from), sum = money(o.cents, o.currency);
  return asking
    ? <div className="note"><p>Did {name} pay you {sum}?</p><div className="row"><Btn kind="small dark" onClick={() => act("POST", "/costs", { title: "Paid back", cents: o.cents, currency: o.currency, paidBy: o.from, split: [o.to], payback: true }, "Marked as paid")}>Yes, mark it paid</Btn><Btn kind="small" onClick={() => setAsking(false)}>Not yet</Btn></div></div>
    : <div className="strip"><span>{name} owes you <b>{sum}</b></span><Btn kind="small" onClick={() => setAsking(true)}>Paid</Btn></div>;
}
