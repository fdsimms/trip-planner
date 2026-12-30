import { useEffect, useState } from "react";
import { offeredCurrencies, plannedLines, usedCurrencies } from "../../shared/costs.ts";
import { dayText } from "../../shared/dates.ts";
import { money } from "../../shared/parts.ts";
import { eachIn, needsRates, rateText, shownIn, totalIn, type Rates, type Total, type TotalLine } from "../../shared/total.ts";
import { CURRENCIES, CURRENCY_NAMES, type Currency } from "../../shared/types.ts";
import { api } from "./api.ts";
import { useTrip } from "./ctx.ts";
import { settled } from "./settled.ts";
import { Btn, Choice, Sheet } from "./ui.tsx";

/** More can come back than went out, for someone who has only been paid back so far. */
const sum = (cents: number, currency: Currency, about: boolean) => `${about ? "About " : ""}${money(Math.abs(cents), currency)}${cents < 0 ? " back" : ""}`;

/** What the whole trip comes to, at the top of Costs. How it's worked out is `shared/total.ts`. */
export function TripTotal() {
  const { trip, me } = useTrip();
  const [how, setHow] = useState(false);
  const [rates, setRates] = useState<Rates | null | "asking">("asking");
  const to = shownIn(trip), needed = needsRates(trip, to);
  useEffect(() => { if (needed) api<{ rates: Rates | null }>("GET", "/rates").then((r) => setRates(r.rates), () => setRates(null)); }, [needed]);
  if (!trip.costs.some((c) => !c.payback) && !plannedLines(trip).length) return null;
  const { all, who } = settled(trip), ids = all(me.id), known = rates === "asking" ? null : rates;
  const total = totalIn(trip, ids, to, known), waiting = !total && rates === "asking";
  const mine = total && total.soFar + total.toCome;
  return (
    <section className="stack tight">
      <div className="note">
        <span className="soft">What the trip comes to for {who(me.id)}</span>
        {total ? <>
          <b className="big">{mine ? sum(mine, to, !total.exact) : "Nothing so far"}</b>
          {total.soFar !== 0 && total.toCome !== 0 && <><div className="line"><span className="grow">Your part so far</span><span>{sum(total.soFar, to, true)}</span></div><div className="line"><span className="grow">Your part still to come</span><span>{sum(total.toCome, to, true)}</span></div></>}
          {trip.people.length > ids.length && <div className="line"><span className="grow">For everyone, in all</span><span>{sum(total.everyone, to, !total.exact)}</span></div>}
        </> : waiting ? <p role="status">Getting today's exchange rates</p>
          : <>{eachIn(trip, ids).map((s) => <b key={s.currency} className="big">{sum(s.cents, s.currency, true)}</b>)}<p>These can't be added up right now, because there are no exchange rates. Try again later.</p></>}
      </div>
      {(total || (!waiting && usedCurrencies(trip).length === 1)) && <div className="row links"><Btn kind="ghost" onClick={() => setHow(true)}>{total ? "How this adds up" : "Show it in another currency"}</Btn></div>}
      {how && <HowSheet total={total} rates={known} to={to} whose={ids.length > 1 ? who(me.id) : null} onClose={() => setHow(false)} />}
    </section>
  );
}

function HowSheet({ total, rates, to, whose, onClose }: { total: Total | null; rates: Rates | null; to: Currency; /** Who's counted together, when it isn't only them. */ whose: string | null; onClose: () => void }) {
  const { trip, me, act } = useTrip();
  const show = (shown: Currency) => { if (shown !== to) void act("PATCH", `/people/${me.id}`, { shownIn: shown }); };
  const offered = offeredCurrencies(trip), options = offered.includes(to) ? offered : [...offered, to];
  const others = CURRENCIES.filter((c) => !options.includes(c)).sort((a, b) => CURRENCY_NAMES[a].localeCompare(CURRENCY_NAMES[b]));
  const converted = total ? [...new Set([...total.paid, ...total.planned].map((l) => l.currency))].filter((c) => c !== to) : [];
  const said = rates ? converted.flatMap((c) => rateText(c, to, rates) ?? []) : [];
  const lines = (all: TotalLine[]) => <ul className="rows">{all.map((l) => (
    <li key={l.currency} className="line"><span className="grow"><b>{CURRENCY_NAMES[l.currency]}</b>{l.currency !== to && <span className="soft">{sum(l.about, to, true)}</span>}</span><span>{sum(l.cents, l.currency, false)}</span></li>))}</ul>;
  return (
    <Sheet title={total ? "How this adds up" : "Show it in another currency"} unsaved={false} onClose={onClose}>
      <Choice label="Show it in" value={to} options={options.map((c) => [c, c] as const)} onChange={show} />
      <label className="field"><span className="label">Or another currency</span><select value="" onChange={(e) => show(e.target.value as Currency)}><option value="">Pick a currency</option>{others.map((c) => <option key={c} value={c}>{CURRENCY_NAMES[c]}</option>)}</select></label>
      {total && total.paid.length > 0 && <section><h2>{whose ? `What was paid for ${whose}` : "Your part of what was paid"}</h2>{lines(total.paid)}</section>}
      {total && total.planned.length > 0 && <section><h2>{whose ? `What's planned for ${whose}` : "Your share of what's planned"}</h2>{lines(total.planned)}</section>}
      {said.length > 0 && <div className="hint stack tight">{said.map((s) => <p key={s}>{s}.</p>)}<p>That's from {dayText(rates!.day)}. It changes every day, so this is only a rough total. What people owe each other stays in the currency it was paid in.</p></div>}
    </Sheet>
  );
}
