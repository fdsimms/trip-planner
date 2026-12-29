import { asDate, rangeText } from "../../shared/dates.ts";
import { holidayIn, holidayOn, nightsText, weekdaysText, weeksOf, type Span } from "../../shared/when.ts";

/** Past this many weeks a calendar is too tall to compare, so the days are only said. */
const MOST_WEEKS = 6;

/** One set of dates as a small calendar, with a key under it that's a copy of the ringed holiday. Spans only, so it can sit in a button. */
export function DateSpan({ span, title = true }: { span: Span; title?: boolean }) {
  const { from, to } = span;
  const days = weeksOf(span);
  const drawn = days.length <= MOST_WEEKS * 7;
  const holiday = holidayOn(span);
  const nights = nightsText(span);
  // The key wears the same classes as its day, so the two look alike.
  const look = (d: string) => [d === from || d === to ? "end" : d > from && d < to ? "mid" : "out", d === holiday?.day ? "holiday" : ""].join(" ");
  return (
    <span className="datespan">
      {(title || nights) && <span className="datehead">{title && <b>{rangeText(from, to)}</b>}{nights && <span className="soft">{nights}</span>}</span>}
      <span className={drawn ? "aloud" : "soft"}>{weekdaysText(span)}</span>
      {holiday && <span className={drawn ? "aloud" : "soft"}>{holidayIn(span)}</span>}
      {drawn && <span className="datecells" aria-hidden="true">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="soft">{d}</span>)}
        {days.map((d) => <i key={d} className={look(d)}>{asDate(d).getDate()}</i>)}
      </span>}
      {drawn && holiday && <span className="datekey" aria-hidden="true"><i className={look(holiday.day)}>{asDate(holiday.day).getDate()}</i>{holiday.name}</span>}
    </span>
  );
}
