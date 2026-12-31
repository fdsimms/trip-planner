import { Who } from "./Who.tsx";
import { useState } from "react";
import type { Owes } from "../../shared/costs.ts";
import { money } from "../../shared/parts.ts";
import { PAY_KINDS, PAY_NAMES, payWays, type PayKind } from "../../shared/pay.ts";
import { personOf, useTrip } from "./ctx.ts";
import { settled } from "./settled.ts";
import { Btn, Field, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

const WHO_SEES = "Only people on this trip see these.";
const EXAMPLES: Record<PayKind, string> = { venmo: "e.g. @robin", cashapp: "e.g. $robin", zelle: "e.g. 555-0100", interac: "e.g. robin@example.com", other: "e.g. PayPal, robin@example.com" };

/** The ways to pay someone you owe, and saying you did. */
export function PaySheet({ owes, onClose }: { owes: Owes; onClose: () => void }) {
  const { trip, act, say } = useTrip();
  const { all, who } = settled(trip), several = all(owes.to).length > 1, name = who(owes.to);
  const ways = all(owes.to).flatMap((id) => payWays(personOf(trip, id)?.pay).map((w) => ({ ...w, key: id + w.kind, owner: id })));
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); say("Copied"); } catch { say("Couldn't copy it. Press and hold to copy it yourself.", true); }
  };
  const paid = async () => { if (await act("POST", "/costs", { title: "Paid back", cents: owes.cents, currency: owes.currency, paidBy: owes.from, split: [owes.to], payback: true }, "Marked as paid")) onClose(); };
  return (
    <Sheet title={`Pay ${name} ${money(owes.cents, owes.currency)}`} unsaved={false} onClose={onClose}>
      {!ways.length && <p>{name} {several ? "haven't" : "hasn't"} added a way to be paid. Ask how, and mark it here once you've paid.</p>}
      {ways.length > 0 && <><ul className="rows">{ways.map((w) => <li key={w.key} className="line">
        <span className="grow"><b>{several && <><Who id={w.owner} />, </>}{w.name}</b><span className="soft code">{w.text}</span></span>
        {w.url ? <a className="btn small" href={w.url} target="_blank" rel="noreferrer">Open</a> : <Btn kind="small" onClick={() => copy(w.text)}>Copy</Btn>}
      </li>)}</ul><p className="hint">{WHO_SEES}</p></>}
      <Btn kind="main" onClick={paid}>I paid {name}</Btn>
    </Sheet>
  );
}

/** Your own, which only you can change. */
export function MyPaySheet({ onClose }: { onClose: () => void }) {
  const { trip, me, act } = useTrip();
  const [f, setF] = useState(() => Object.fromEntries(payWays(trip.people.find((p) => p.id === me.id)?.pay).map((w) => [w.kind, w.text])) as Partial<Record<PayKind, string>>);
  const [, edited] = useOpened(f);
  return (
    <Sheet title="How people can pay you" unsaved={edited} onClose={onClose}>
      <p className="soft">{WHO_SEES}</p>
      {PAY_KINDS.map((k) => <Field key={k} label={`${PAY_NAMES[k]} (optional)`} value={f[k] ?? ""} autoCapitalize="off" autoCorrect="off" onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={EXAMPLES[k]} />)}
      <Btn kind="main" onClick={async () => { if (await act("PUT", "/pay", f, "Saved")) onClose(); }}>Save</Btn>
    </Sheet>
  );
}
