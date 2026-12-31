import { asDate, weekdayText } from "../../shared/dates.ts";
import { weeksOf } from "../../shared/when.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The trip's own weeks, to pick days from. It's used over a date field because an iPhone's ignores which days are part of the trip. */
export function TripDays({ first, last, from, to, off, onTap }: { /** The trip's first and last day. */ first: string; last: string; /** What's picked. */ from: string; to: string; /** Why a day can't be picked, such as the stop that has it. */ off?: (day: string) => string | undefined; onTap: (day: string) => void }) {
  return (
    <div className="cal-grid">
      {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
      {weeksOf({ from: first, to: last }).map((d) => {
        const date = asDate(d), outside = d < first || d > last, why = outside ? undefined : off?.(d);
        const end = d === from || d === to, mid = !!from && !!to && d > from && d < to;
        return (
          <button type="button" key={d} disabled={outside || !!why} className={end ? "end" : mid ? "mid" : why ? "taken" : ""} aria-label={why ? `${weekdayText(d)}, ${why}` : weekdayText(d)} aria-pressed={end || mid} onClick={() => onTap(d)}>
            {date.getDate()}
            {(d === first || (!outside && date.getDate() === 1)) && <small>{MONTHS[date.getMonth()]}</small>}
          </button>
        );
      })}
    </div>
  );
}
