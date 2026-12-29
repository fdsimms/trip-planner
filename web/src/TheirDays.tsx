import { useState } from "react";
import type { Away, Person } from "../../shared/types.ts";
import { daysBetween, rangeText, weekdayName, weekdayText } from "../../shared/dates.ts";
import { names, useTrip } from "./ctx.ts";
import { Choice } from "./ui.tsx";

/** "Monday to Wednesday", for someone who isn't there the whole trip, or "" for someone who is. A trip longer than a
 *  week has two Mondays, so it says the dates. */
export function daysText({ startsOn, endsOn }: { startsOn: string | null; endsOn: string | null }, p: Away): string {
  if (!startsOn || !endsOn || (!p.arrives && !p.leaves)) return "";
  const from = p.arrives ?? startsOn, to = p.leaves ?? endsOn;
  if (daysBetween(startsOn, endsOn).length > 7) return rangeText(from, to);
  return from === to ? weekdayName(from) : `${weekdayName(from)} to ${weekdayName(to)}`;
}

/** Which of the trip's days someone is there for. Each pick is saved as it's made. */
export function TheirDays({ person: p, from, to }: { person: Person; from: string; to: string }) {
  const { me, act } = useTrip();
  const mine = p.id === me.id;
  const [some, setSome] = useState(!!(p.arrives || p.leaves));
  const first = p.arrives ?? from, last = p.leaves ?? to;
  const save = (arrives: string | null, leaves: string | null) => act("PATCH", `/people/${p.id}`, { arrives, leaves }, "Saved");
  const away = daysBetween(from, to).filter((d) => d < first || d > last);
  const pick = (label: string, value: string, days: string[], onChange: (day: string) => void) => (
    <label className="field"><span className="label">{label}</span><select value={value} onChange={(e) => onChange(e.target.value)}>{days.map((d) => <option key={d} value={d}>{weekdayText(d)}</option>)}</select></label>
  );
  return (
    <section className="stack tight">
      <div className="note"><span className="soft block">Trip dates</span><b>{rangeText(from, to)}</b></div>
      <Choice label={mine ? "Which days are you there?" : "Which days are they there?"} value={some ? "some" : "all"} options={[["all", "The whole trip"], ["some", "Only some of it"]]}
        onChange={(v) => { setSome(v === "some"); if (v === "all" && (p.arrives || p.leaves)) void save(null, null); }} />
      {some && <>
        {pick("First day", first, daysBetween(from, last), (d) => void save(d, p.leaves))}
        {pick("Last day", last, daysBetween(first, to), (d) => void save(p.arrives, d))}
        {away.length > 0 && <p className="note"><b>Not there</b><br />{names(away.map(weekdayText))}</p>}
      </>}
    </section>
  );
}
