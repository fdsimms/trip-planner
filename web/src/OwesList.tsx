import { useState } from "react";
import type { Owes } from "../../shared/costs.ts";
import { money } from "../../shared/parts.ts";
import { payWays } from "../../shared/pay.ts";
import { PaySheet } from "./Pay.tsx";
import { personOf, useTrip } from "./ctx.ts";
import { SendOwes } from "./Sending.tsx";
import { settled } from "./settled.ts";
import { Btn } from "./ui.tsx";

/** Who owes whom, yours first, with what it all comes to for you when it's more than one line. */
export function OwesList() {
  const { trip, me, planner, act } = useTrip();
  const [paying, setPaying] = useState("");
  const [sending, setSending] = useState<Owes | null>(null);
  const { owes, all, who, mine, owe } = settled(trip);
  const list = [...owes].sort((a, b) => Number(mine(b)) - Number(mine(a)));
  const waysFor = (id: string) => all(id).flatMap((x) => payWays(personOf(trip, x)?.pay));
  const key = (o: Owes) => o.from + o.to + o.currency;
  const sums = [...new Set(list.filter(mine).map((o) => o.currency))].flatMap((currency) => {
    const those = list.filter((o) => mine(o) && o.currency === currency), cents = those.reduce((n, o) => n + (o.from === me.id ? -o.cents : o.cents), 0);
    return those.length > 1 ? [{ currency, cents }] : [];
  });
  return (
    <section>
      <h2>{owes.length ? "Who owes whom" : "Everyone is even"}</h2>
      {sums.map((s) => <p key={s.currency}>{who(me.id, true)} {s.cents < 0 ? "owe" : "get back"} <b>{money(Math.abs(s.cents), s.currency)}</b> in all.</p>)}
      <ul className="rows">{list.map((o) => paying === key(o) ? (
        <li key={key(o)} className="stack tight"><p>Did {who(o.from)} pay {who(o.to)} {money(o.cents, o.currency)}?</p><div className="row">
          <Btn kind="small dark" onClick={async () => { if (await act("POST", "/costs", { title: "Paid back", cents: o.cents, currency: o.currency, paidBy: o.from, split: [o.to], payback: true }, "Marked as paid")) setPaying(""); }}>Yes, mark it paid</Btn>
          <Btn kind="small" onClick={() => setPaying("")}>Not yet</Btn>
        </div></li>
      ) : (
        <li key={key(o)} className="line"><span className="grow">{who(o.from, true)} {owe(o.from)} {who(o.to)}<b className="block">{money(o.cents, o.currency)}</b></span>
          {o.from === me.id && waysFor(o.to).length ? <Btn kind="small dark" onClick={() => setSending(o)}>Pay</Btn> : (mine(o) || planner) && <Btn kind="small" onClick={() => setPaying(key(o))}>Mark as paid</Btn>}</li>
      ))}</ul>
      {owes.length > 0 && <div className="row links"><SendOwes /></div>}
      {sending && <PaySheet owes={sending} onClose={() => setSending(null)} />}
    </section>
  );
}
