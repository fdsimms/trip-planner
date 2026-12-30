import { type ReactNode, useState } from "react";
import { isAsked, payers } from "../../../shared/asked.ts";
import type { Cost, Planned } from "../../../shared/types.ts";
import { amountProblem, amountsProblem, inParts, likelyCurrency, newSplit, offeredCurrencies, plannedLines, plannedShare, shares, toCents, type PlannedLine } from "../../../shared/costs.ts";
import { payWays } from "../../../shared/pay.ts";
import { MyPaySheet } from "../Pay.tsx";
import { OwesList } from "../OwesList.tsx";
import { ShareSheet } from "../ShareSheet.tsx";
import { settled } from "../settled.ts";
import { ownSums } from "../../../shared/off.ts";
import { money } from "../../../shared/parts.ts";
import { centsText, nameOf, names, personOf, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Icon, Nothing, Remove, Sheet } from "../ui.tsx";
import { changed } from "../../../shared/edits.ts";
import { useOpened } from "../unsaved.ts";
import { newAbout, useSawNews } from "../NewNews.tsx";

export function Costs() {
  const { trip, me, planner, act } = useTrip();
  useSawNews(newAbout(trip, "cost", "purse"));
  const [open, setOpen] = useState<Cost | "new" | null>(null);
  const [estimate, setEstimate] = useState<Planned | null>(null);
  const [settling, setSettling] = useState<PlannedLine | null>(null);
  const [sharing, setSharing] = useState(false);
  const [mineOpen, setMineOpen] = useState(false);
  const waysFor = (id: string) => payWays(personOf(trip, id)?.pay);
  const planned = plannedLines(trip);
  const myShare = plannedShare(planned, me.id);
  const forWhom = (ids: string[]) => {
    const others = trip.people.filter((p) => !ids.includes(p.id));
    // Someone who isn't coming anymore isn't one of everyone, and can still have a part in it.
    const off = ids.filter((id) => !trip.people.some((p) => p.id === id));
    if (!others.length) return names(["everyone", ...off.map((id) => nameOf(trip, id))]);
    return !off.length && others.every((p) => !isAsked(p)) ? `everyone but ${names(others.map((p) => p.name))}` : names(ids.map((p) => you(p)));
  };
  const { all, who } = settled(trip), together = all(me.id);
  // What it has come to so far, with whoever shares money with them.
  const spent = ownSums(trip.costs, me.id).map(({ currency }) => ({ currency, cents: together.reduce((n, id) => n + (ownSums(trip.costs, id).find((x) => x.currency === currency)?.part ?? 0), 0) })).filter((x) => x.cents);
  const you = (id: string, start = false) => (id === me.id ? (start ? "You" : "you") : nameOf(trip, id));
  return (
    <>
      <Head title="Costs" back={`#/t/${trip.id}/more`}><Btn kind="small dark" onClick={() => setOpen("new")}><Icon name="plus" size={20} />Add</Btn></Head>
      <div className="stack narrow">
        {!trip.costs.length && !planned.length && <Nothing title="Nothing to split yet"><p>Add what you pay for as you go. The app works out who owes whom.</p></Nothing>}
        {trip.costs.length > 0 && <OwesList />}
        {planned.length > 0 && <section><h2>Planned</h2><p className="soft">What you expect to spend. Nobody owes anything for these.</p><ul className="rows">{planned.map((l) => {
          const what = <><span className="grow"><b>{l.title}</b>{l.house ? <><span className="soft">From the house's price</span>{l.paid > 0 && <span className="soft">{money(l.paid, l.currency)} is paid already</span>}</> : <span className="soft">{l.each != null ? `${money(l.each, l.currency)} each, for ${forWhom(l.people)}` : `For ${forWhom(l.people)}`}</span>}</span><span>{money(l.cents, l.currency)}</span></>;
          return <li key={l.id}>{l.house ? <a className="line" href={`#/t/${trip.id}/house/${l.id}`}>{what}</a> : planner ? <button type="button" className="line" onClick={() => setEstimate(trip.planned.find((p) => p.id === l.id)!)}>{what}</button> : <div className="line">{what}</div>}</li>;
        })}</ul>{myShare.length > 0 && <div className="note"><span className="soft">Your share of what's planned</span>{myShare.map((s) => <b key={s.currency} className="big">About {money(s.cents, s.currency)}</b>)}</div>}</section>}
        {trip.costs.length > 0 && <section><h2>What was paid</h2><ul className="rows">{trip.costs.map((c) => {
          const mine = planner || c.addedBy === me.id || c.paidBy === me.id;
          const what = <><span className="grow"><b>{c.payback ? `${you(c.paidBy, true)} paid ${you(c.split[0])} back` : c.title}</b>{!c.payback && <span className="soft">{you(c.paidBy, true)} {c.cents < 0 ? "got it back" : "paid"}, for {forWhom(c.split)}</span>}{Object.keys(c.amounts).length > 0 && c.split.includes(me.id) && <span className="soft">Your part is {money(Math.abs(shares(c).get(me.id)!), c.currency)}</span>}</span><span>{c.cents < 0 && "Back "}{money(Math.abs(c.cents), c.currency)}</span></>;
          return <li key={c.id}>{mine ? <button type="button" className="line" onClick={() => setOpen(c)}>{what}</button> : <div className="line">{what}</div>}</li>;
        })}</ul>{spent.length > 0 && <div className="note"><span className="soft">{together.length > 1 ? `What it comes to for ${who(me.id)}` : "Your part of what was paid"}</span>{spent.map((s) => <b key={s.currency} className="big">{money(s.cents, s.currency)}</b>)}</div>}</section>}
        <ul className="rows"><li><button type="button" className="line" onClick={() => setSharing(true)}><span className="grow"><b>Sharing money</b><span className="soft">{together.length > 1 ? `You share with ${names(together.slice(1).map((id) => nameOf(trip, id)))}` : "For a couple, or a family with one wallet"}</span></span><Icon name="next" /></button></li>
          <li><button type="button" className="line" onClick={() => setMineOpen(true)}><span className="grow"><b>How people can pay you</b><span className="soft">{waysFor(me.id).map((w) => w.name).join(", ") || "Nothing added"}</span></span><Icon name="next" /></button></li></ul>
      </div>
      {open && <CostSheet cost={open === "new" ? undefined : open} onClose={() => setOpen(null)} />}
      {estimate && <PlannedSheet planned={estimate} onPaid={() => { setSettling(planned.find((l) => l.id === estimate.id) ?? null); setEstimate(null); }} onClose={() => setEstimate(null)} />}
      {sharing && <ShareSheet onClose={() => setSharing(false)} />}
      {mineOpen && <MyPaySheet onClose={() => setMineOpen(false)} />}
      {settling && <CostSheet paying={settling} onClose={() => setSettling(null)} />}
    </>
  );
}

/** `paying` is something planned, or a place to stay, that was paid or partly paid. */
export function CostSheet({ cost, paying, onClose }: { cost?: Cost; paying?: PlannedLine; onClose: () => void }) {
  const { trip, me, planner, act, say, there } = useTrip();
  const fresh = newSplit(trip, me.id, there.day);
  const [kind, setKind] = useState<"paid" | "back" | "planned">(cost && cost.cents < 0 ? "back" : "paid"), back = kind === "back";
  const [more, setMore] = useState(false);
  const [title, setTitle] = useState(cost?.title ?? paying?.title ?? "");
  const [amount, setAmount] = useState(centsText(cost ? Math.abs(cost.cents) : paying?.cents ?? null));
  const [currency, setCurrency] = useState(cost?.currency ?? paying?.currency ?? likelyCurrency(trip));
  const [paidBy, setPaidBy] = useState(cost?.paidBy ?? me.id);
  const [split, setSplit] = useState(cost?.split ?? paying?.people ?? fresh.split);
  // Someone who misses a night pays less of a house, however much of it this was.
  const byNights = paying?.parts && new Set(Object.values(paying.parts)).size > 1 ? paying.parts : null;
  const [uneven, setUneven] = useState(!!byNights || Object.keys(cost?.amounts ?? {}).length > 0);
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(cost?.amounts ?? byNights ?? {}).map(([id, n]) => [id, centsText(Math.abs(n))])));
  const [ownAmounts, setOwnAmounts] = useState(!byNights);
  const typeAmount = (text: string) => {
    setAmount(text);
    const n = toCents(text);
    if (byNights && !ownAmounts && n != null && !amountProblem(n, currency)) setTyped(Object.fromEntries(Object.entries(inParts(byNights, n, currency)).map(([id, c]) => [id, centsText(c)])));
  };
  const cents = toCents(amount);
  // The typed boxes that count: someone in the split, with something in their box.
  const filled = uneven ? split.filter((id) => typed[id]?.trim()) : [];
  const amounts = Object.fromEntries(filled.map((id) => [id, toCents(typed[id]) ?? 0]));
  const signed = (n: number) => (back ? -n : n);
  const body = { title, cents: cents == null ? null : signed(cents), currency, paidBy, split, amounts: Object.fromEntries(Object.entries(amounts).map(([id, n]) => [id, signed(n)])) };
  const [was] = useOpened(body);
  const [, edited] = useOpened({ title, amount, currency, paidBy, split, uneven, typed });
  const remove = <Remove label="Delete it" sure="Delete this for everyone? What people owe will change." onRemove={async () => { if (await act("DELETE", `/costs/${cost?.id}`, undefined, "Deleted")) onClose(); }} />;
  if (cost?.payback) return <Sheet title="Paid back" unsaved={false} onClose={onClose}><p>{nameOf(trip, cost.paidBy)} paid {nameOf(trip, cost.split[0])} {money(cost.cents, cost.currency)}.</p>{remove}</Sheet>;
  // Whoever isn't coming anymore is only offered where they already are.
  const off = (trip.off ?? []).filter((p) => cost?.paidBy === p.id || cost?.split.includes(p.id));
  const people = [...trip.people, ...off].map((p) => [p.id, p.id === me.id ? "Me" : p.name] as const);
  const parts = cents == null ? null : shares({ cents, split, amounts, currency });
  const plans = trip.items.filter((i) => i.in.length > 0 && i.in.length < trip.people.length);
  const save = async () => {
    if (cents == null) return say("Type the amount as a number, like 45.50.", true);
    if (filled.some((id) => toCents(typed[id]) == null)) return say("Type each amount as a number, like 45.50.", true);
    const wrong = amountsProblem({ cents, split, amounts, currency });
    if (wrong) return say(wrong, true);
    if (await act(cost ? "PATCH" : "POST", cost ? `/costs/${cost.id}` : "/costs", cost ? changed(was, body, [["cents", "currency"], ["split", "amounts"]]) : { ...body, ...(paying?.house ? { stayId: paying.id } : { planned: paying?.id, moreToPay: more && partly }) }, cost ? "Saved" : "Added")) onClose();
  };
  const which = !cost && !paying && <Choice value={kind} options={[["paid", "Paid"], ["back", "Money back"], ...(planner ? [["planned", "Planned"] as const] : [])]} onChange={setKind} />;
  // Less than what was planned can be a deposit, or all there was to pay.
  const partly = !!paying && currency === paying.currency && cents != null && cents < paying.cents;
  if (kind === "planned") return <PlannedSheet which={which} onClose={onClose} />;
  return (
    <Sheet title={cost ? "Change this" : paying?.house ? "Add what was paid" : "Add a cost"} unsaved={edited} onClose={onClose}>
      {which}
      <Field label="What was it?" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={back ? "e.g. The ferry, refunded" : "e.g. Groceries"} />
      <Field label="How much?" inputMode="decimal" value={amount} onChange={(e) => typeAmount(e.target.value)} placeholder="e.g. 84.20" />
      <Choice value={currency} options={offeredCurrencies(trip).map((c) => [c, c] as const)} onChange={setCurrency} />
      {paying?.house && <p className="hint">{partly ? `${money(paying.cents - cents!, currency)} will still be planned.` : "That's all of it, so it comes off Planned."}</p>}
      {paying && !paying.house && partly && <Choice label={`Is there more to pay for ${paying.title}?`} value={more ? "more" : "all"} options={[["all", "No, that's all of it"], ["more", "Yes, this was a part"]]} onChange={(v) => setMore(v === "more")} />}
      {paying && !paying.house && <p className="hint">{more && partly ? `${money(paying.cents - cents!, currency)} will still be planned.` : `This takes ${paying.title} off Planned.`}</p>}
      <Choice label={back ? "Who got it?" : "Who paid?"} value={paidBy} options={people} onChange={setPaidBy} />
      <div className="field" role="group" aria-label="Who was it for?"><span className="label">Who was it for?</span><div className="choice wrap">{people.map(([id, name]) => <button type="button" key={id} aria-pressed={split.includes(id)} onClick={() => setSplit(split.includes(id) ? split.filter((x) => x !== id) : [...split, id])}>{name}</button>)}</div>{!uneven && cents != null && split.length > 0 && <p className="hint">About {money(Math.round(cents / split.length), currency)} each</p>}{!cost && !paying && <Gone left={fresh.left} />}</div>
      {plans.length > 0 && <label className="field"><span className="label">Only who's in for (optional)</span><select value="" onChange={(e) => { const item = plans.find((i) => i.id === e.target.value); if (item) setSplit(item.in); }}><option value="">Pick something on the plan</option>{plans.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></label>}
      <Choice value={uneven ? "typed" : "even"} options={[["even", "The same each"], ["typed", "Different amounts"]]} onChange={(v) => setUneven(v === "typed")} />
      {uneven && split.length > 0 && <div className="field"><ul className="rows">{people.filter(([id]) => split.includes(id)).map(([id, name]) => <li key={id}><label className="line"><span className="grow"><b>{name}</b></span><input className="amount" inputMode="decimal" value={typed[id] ?? ""} onChange={(e) => { setOwnAmounts(true); setTyped({ ...typed, [id]: e.target.value }); }} placeholder={parts ? centsText(parts.get(id) ?? 0) : ""} /></label></li>)}</ul><p className="hint">Leave a box empty to split what's left.</p></div>}
      <Btn kind="main" onClick={save}>{cost ? "Save" : "Add"}</Btn>
      {cost && remove}
    </Sheet>
  );
}

/** Why somebody isn't picked for something new. */
const Gone = ({ left }: { left: string[] }) => left.length > 0 && <p className="hint">{names(left)} {left.length === 1 ? "isn't" : "aren't"} picked, because they've left. Tap a name to add them.</p>;

/** Something the trip is expected to cost. Only planners get here. */
function PlannedSheet({ planned, which, onPaid, onClose }: { planned?: Planned; which?: ReactNode; onPaid?: () => void; onClose: () => void }) {
  const { trip, me, act, say, there } = useTrip();
  const fresh = newSplit(trip, me.id, there.day);
  const [title, setTitle] = useState(planned?.title ?? "");
  const [amount, setAmount] = useState(centsText(planned?.cents ?? null));
  const [each, setEach] = useState(planned?.each ?? false);
  const [currency, setCurrency] = useState(planned?.currency ?? trip.planned?.[0]?.currency ?? likelyCurrency(trip));
  const everyone = payers(trip.people).map((p) => p.id);
  const [split, setSplit] = useState(planned?.split.length ? planned.split : planned ? everyone : fresh.split);
  const cents = toCents(amount);
  const body = { title, cents, each, currency, split };
  const [was] = useOpened(body);
  const [, edited] = useOpened({ ...body, amount });
  const save = async () => {
    if (cents == null) return say("Type the amount as a number, like 45.50.", true);
    if (!split.length) return say("Pick who it's for.", true);
    const parts = amountProblem(cents, currency);
    if (parts) return say(parts, true);
    if (await act(planned ? "PATCH" : "POST", planned ? `/planned/${planned.id}` : "/planned", planned ? changed(was, body, [["cents", "currency", "each"]]) : body, planned ? "Saved" : "Added")) onClose();
  };
  return (
    <Sheet title={planned ? "Change this" : "Add a cost"} unsaved={edited} onClose={onClose}>
      {which}
      <Field label="What is it?" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Rental car" />
      <Field label="About how much?" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 640" />
      <Choice value={each ? "each" : "all"} options={[["all", "For all of it"], ["each", "For each person"]]} onChange={(v) => setEach(v === "each")} />
      <Choice value={currency} options={offeredCurrencies(trip).map((c) => [c, c] as const)} onChange={setCurrency} />
      <div className="field" role="group" aria-label="Who is it for?"><span className="label">Who is it for?</span><div className="choice wrap">{trip.people.map((p) => <button type="button" key={p.id} aria-pressed={split.includes(p.id)} onClick={() => setSplit(split.includes(p.id) ? split.filter((x) => x !== p.id) : [...split, p.id])}>{p.id === me.id ? "Me" : p.name}</button>)}</div>{!each && cents != null && split.length > 0 && <p className="hint">About {money(Math.round(cents / split.length), currency)} each</p>}{!planned && <Gone left={fresh.left} />}</div>
      <Btn kind="main" onClick={save}>{planned ? "Save" : "Add"}</Btn>
      {onPaid && <Btn onClick={onPaid}>Paid it</Btn>}
      {planned && <Remove label="Delete it" sure="Delete this for everyone?" onRemove={async () => { if (await act("DELETE", `/planned/${planned.id}`, undefined, "Deleted")) onClose(); }} />}
    </Sheet>
  );
}
