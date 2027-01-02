import { useState } from "react";
import { offeredCurrencies, toCents } from "../../shared/costs.ts";
import { names } from "../../shared/names.ts";
import { short } from "../../shared/parts.ts";
import { maxOf } from "../../shared/spend.ts";
import { nightsThere } from "../../shared/spending.ts";
import { shownIn } from "../../shared/total.ts";
import type { Currency, Person, Spend, Stop, TripView } from "../../shared/types.ts";
import { phoneCurrency } from "./currency.ts";
import { centsText, useTrip } from "./ctx.ts";
import { Btn, Choice, Field } from "./ui.tsx";

/** Who else sees what somebody says about places: the planners. Empty for a planner with no others. */
export const whoSees = (trip: TripView, person: Person): string => names(trip.people.filter((p) => p.planner && p.id !== person.id).map((p) => p.name));

/**
 * What somebody can spend on a place to stay, for their own part of a night. They type it (the owner's choice, 31 December 2026, over picking from a few amounts).
 * While there's nothing typed that can be read, it's up to nothing, which isn't an answer yet (`isSaid`). `asked` is for a page with the question at its top.
 */
export function SpendChoice({ spend, person, stop, asked = false, onChange }: { spend: Spend | undefined; person: Person; stop?: Stop; asked?: boolean; onChange: (spend: Spend) => void }) {
  const { trip } = useTrip();
  const max = maxOf(spend), theirs = person.id !== trip.me;
  const [typed, setTyped] = useState(centsText(max?.max || null)), [currency, setCurrency] = useState<Currency>(max?.currency ?? shownIn(trip, phoneCurrency())), [other, setOther] = useState(false);
  const offered = offeredCurrencies(trip), options = offered.includes(currency) ? offered : [...offered, currency];
  const upTo = (text: string, c: Currency) => onChange({ max: toCents(text) ?? 0, currency: c });
  const nights = nightsThere(trip, person, stop), question = `What can ${theirs ? person.name : "you"} spend on places to stay?`, sees = theirs ? `planners and ${person.name}` : whoSees(trip, person);
  return (
    <div className="stack tight">
      <Choice label={asked ? undefined : question} named={question} value={max ? "upTo" : (spend as "any" | "private" | undefined)}
        options={[["upTo", "Up to an amount"], ["any", "Any price is fine"], ["private", theirs ? "Would rather not say" : "I'd rather not say"]]} onChange={(v) => (v === "upTo" ? upTo(typed, currency) : onChange(v))} />
      {max && <Field label={`The most for ${theirs ? person.name : "you"}, a night`} inputMode="decimal" value={typed} placeholder="e.g. 120" onChange={(e) => { setTyped(e.target.value); upTo(e.target.value, currency); }}
        hint={`In ${currency}.${max.max && nights > 1 ? ` That's ${short(max.max * nights, currency)} for ${theirs ? `${person.name}'s` : "your"} ${nights} nights${stop ? " there" : ""}.` : ""}`} />}
      {max && options.length > 1 && (other ? <Choice label="Currency" value={currency} options={options.map((c) => [c, c] as const)} onChange={(c) => { setCurrency(c); upTo(typed, c); }} />
        : <div className="row links"><Btn kind="ghost" onClick={() => setOther(true)}>Use another currency</Btn></div>)}
      {sees && <p className="hint">Only {sees} can see this.</p>}
    </div>
  );
}
