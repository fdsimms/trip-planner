import { useState } from "react";
import { addDays, asDate, dayKey, daysBetween, monthText, weekdayText } from "../../shared/dates.ts";
import { Icon } from "./ui.tsx";

/** A month to tap a first and last day on. Tapping one day twice makes it both. */
export function Calendar({ from, to, min, onChange }: { from: string; to: string; min: string; onChange: (from: string, to: string) => void }) {
  const [month, setMonth] = useState(`${(from || min).slice(0, 7)}-01`);
  const next = dayKey(new Date(asDate(month).getFullYear(), asDate(month).getMonth() + 1, 1, 12));
  const days = daysBetween(month, addDays(next, -1));
  const tap = (d: string) => (from && !to && d >= from ? onChange(from, d) : onChange(d, ""));
  return (
    <div className="calendar">
      <div className="cal-head">
        <button type="button" className="round" aria-label="Month before" disabled={month <= min} onClick={() => setMonth(`${addDays(month, -1).slice(0, 7)}-01`)}><Icon name="back" /></button>
        <b aria-live="polite">{monthText(month)}</b>
        <button type="button" className="round" aria-label="Month after" onClick={() => setMonth(next)}><Icon name="next" /></button>
      </div>
      <div className="cal-grid">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
        {days.map((d, i) => {
          const end = d === from || d === to;
          return <button type="button" key={d} disabled={d < min} className={end ? "end" : from && to && d > from && d < to ? "mid" : ""} style={i ? undefined : { gridColumnStart: asDate(d).getDay() + 1 }}
            aria-label={weekdayText(d)} aria-pressed={end || (!!to && d > from && d < to)} onClick={() => tap(d)}>{asDate(d).getDate()}</button>;
        })}
      </div>
    </div>
  );
}
