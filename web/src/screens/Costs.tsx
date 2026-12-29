import { useState } from "react";
import type { Cost } from "../../../shared/types.ts";
import { settleUp } from "../../../shared/costs.ts";
import { money } from "../../../shared/parts.ts";
import { centsText, nameOf, names, toCents, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Icon, Nothing, Remove, Sheet } from "../ui.tsx";

export function Costs() {
  const { trip, me, planner, act } = useTrip();
  const [open, setOpen] = useState<Cost | "new" | null>(null);
  const [paying, setPaying] = useState("");
  const mineFirst = (o: { from: string; to: string }) => Number(o.from !== me.id && o.to !== me.id);
  const owes = settleUp(trip.costs).sort((a, b) => mineFirst(a) - mineFirst(b));
  const you = (id: string, start = false) => (id === me.id ? (start ? "You" : "you") : nameOf(trip, id));
  return (
    <>
      <Head title="Costs" back={`#/t/${trip.id}/more`}><Btn kind="small dark" onClick={() => setOpen("new")}><Icon name="plus" size={20} />Add</Btn></Head>
      <div className="stack narrow">
        {!trip.costs.length && <Nothing title="Nothing to split yet"><p>Add what you pay for as you go. The app works out who owes whom.</p></Nothing>}
        {trip.costs.length > 0 && <section><h2>{owes.length ? "To be even" : "Everyone is even"}</h2><ul className="rows">{owes.map((o) => paying === o.from + o.to + o.currency ? <li key={paying} className="stack tight"><p>Did {you(o.from)} pay {you(o.to)} {money(o.cents, o.currency)}?</p><div className="row"><Btn kind="small dark" onClick={async () => { if (await act("POST", "/costs", { title: "Paid back", cents: o.cents, currency: o.currency, paidBy: o.from, split: [o.to], payback: true }, "Marked as paid")) setPaying(""); }}>Yes, mark it paid</Btn><Btn kind="small" onClick={() => setPaying("")}>Not yet</Btn></div></li> : <li key={o.from + o.to + o.currency} className="line"><span className="grow">{you(o.from, true)} {o.from === me.id ? "owe" : "owes"} {you(o.to)}<b className="block">{money(o.cents, o.currency)}</b></span>{(o.from === me.id || o.to === me.id || planner) && <Btn kind="small" onClick={() => setPaying(o.from + o.to + o.currency)}>Paid</Btn>}</li>)}</ul></section>}
        {trip.costs.length > 0 && <section><h2>What was paid</h2><ul className="rows">{trip.costs.map((c) => {
          const mine = planner || c.addedBy === me.id || c.paidBy === me.id;
          const what = <><span className="grow"><b>{c.payback ? `${you(c.paidBy, true)} paid ${you(c.split[0])} back` : c.title}</b>{!c.payback && <span className="soft">{you(c.paidBy, true)} paid, for {c.split.length === trip.people.length ? "everyone" : names(c.split.map((p) => you(p)))}</span>}</span><span>{money(c.cents, c.currency)}</span></>;
          return <li key={c.id}>{mine ? <button type="button" className="line" onClick={() => setOpen(c)}>{what}</button> : <div className="line">{what}</div>}</li>;
        })}</ul></section>}
      </div>
      {open && <CostSheet cost={open === "new" ? undefined : open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CostSheet({ cost, onClose }: { cost?: Cost; onClose: () => void }) {
  const { trip, me, act, say } = useTrip();
  const [title, setTitle] = useState(cost?.title ?? "");
  const [amount, setAmount] = useState(centsText(cost?.cents ?? null));
  const [currency, setCurrency] = useState(cost?.currency ?? trip.costs[0]?.currency ?? ("CAD" as const));
  const [paidBy, setPaidBy] = useState(cost?.paidBy ?? me.id);
  const [split, setSplit] = useState(cost?.split ?? trip.people.map((p) => p.id));
  const remove = <Remove label="Delete it" sure="Delete this for everyone? What people owe will change." onRemove={async () => { if (await act("DELETE", `/costs/${cost?.id}`, undefined, "Deleted")) onClose(); }} />;
  if (cost?.payback) return <Sheet title="Paid back" onClose={onClose}><p>{nameOf(trip, cost.paidBy)} paid {nameOf(trip, cost.split[0])} {money(cost.cents, cost.currency)}.</p>{remove}</Sheet>;
  const people = trip.people.map((p) => [p.id, p.id === me.id ? "Me" : p.name] as const);
  const cents = toCents(amount);
  const save = async () => {
    if (cents == null) return say("Type the amount as a number, like 45.50.", true);
    if (await act(cost ? "PATCH" : "POST", cost ? `/costs/${cost.id}` : "/costs", { title, cents, currency, paidBy, split }, cost ? "Saved" : "Added")) onClose();
  };
  return (
    <Sheet title={cost ? "Change this" : "Add a cost"} onClose={onClose}>
      <Field label="What was it?" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Groceries" />
      <Field label="How much?" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 84.20" />
      <Choice value={currency} options={[["CAD", "Canadian dollars"], ["USD", "US dollars"]]} onChange={setCurrency} />
      <Choice label="Who paid?" value={paidBy} options={people} onChange={setPaidBy} />
      <div className="field" role="group" aria-label="Who was it for?"><span className="label">Who was it for?</span><div className="choice wrap">{people.map(([id, name]) => <button type="button" key={id} aria-pressed={split.includes(id)} onClick={() => setSplit(split.includes(id) ? split.filter((x) => x !== id) : [...split, id])}>{name}</button>)}</div>{cents != null && split.length > 0 && <p className="hint">About {money(Math.round(cents / split.length), currency)} each</p>}</div>
      <Btn kind="main" onClick={save}>{cost ? "Save" : "Add"}</Btn>
      {cost && remove}
    </Sheet>
  );
}
