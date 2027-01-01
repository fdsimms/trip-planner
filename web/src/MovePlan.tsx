import { dayText, rangeText } from "../../shared/dates.ts";
import { byText, movedTo, movesAny, nightsKept } from "../../shared/moving.ts";
import { outsideDays } from "../../shared/rules.ts";
import type { TripView } from "../../shared/types.ts";
import { Rows } from "./Facts.tsx";

const things = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;
/** What a planner is asked about the plan when the trip's first day changes, or null when there's nothing to ask. */
export function toMove(trip: TripView, from: string, to: string) {
  const m = from && to && from <= to ? movedTo(trip, from) : null;
  return movesAny(m) ? m : null;
}
/** Whether the plan moves when nobody has said. With only the first day changed, the trip got longer or shorter, and the plan is probably right where it is. */
export const movesAtFirst = (trip: TripView, from: string, to: string): boolean => !!toMove(trip, from, to) && to !== trip.endsOn;

/** Where the dates are changed, with what each answer does to the plan under it (the owner's pick, 1 January 2027, over asking after they've saved). */
export function MovePlan({ trip, from, to, moves, named = [], onChange }: { trip: TripView; from: string; to: string; moves: boolean; /** Places the page has already said are booked for other days. */ named?: string[]; onChange: (moves: boolean) => void }) {
  const m = movedTo(trip, from)!, when = byText(m.by), inside = (day: string | null) => !!day && day >= from && day <= to;
  // What's booked on the plan stays on its day, and goes back to Ideas like anything else when that isn't a day of the trip anymore.
  const ideas = moves ? [...m.items.filter((i) => !inside(i.day)), ...outsideDays(m.booked, from, to)] : outsideDays(trip.items, from, to);
  const counted = ([["On the plan", m.items.filter((i) => inside(i.day)).length, things], ["Stops", m.stops.length, String], ["Notes on days", Object.keys(m.notes).length, String], ["Jobs", m.jobs.length, String], ["Days people come or leave", m.people.length, String]] as const).filter(([, n]) => n);
  const kept = [...nightsKept(trip.stays).filter((s) => !named.includes(s.id)).map((s) => ({ label: s.title, value: rangeText(s.checkIn!, s.checkOut!) })), ...m.booked.filter((i) => inside(i.day)).map((i) => ({ label: i.title, value: rangeText(i.day!, i.lastDay ?? i.day!) }))];
  return (
    <>
      <div className="field" role="group" aria-labelledby="move-plan"><span className="label" id="move-plan">What happens to the plan?</span>
        <div className="choice list">
          <button type="button" aria-pressed={moves} onClick={() => onChange(true)}><b>Move everything {when}</b><span>Each thing keeps its day of the trip</span></button>
          <button type="button" aria-pressed={!moves} onClick={() => onChange(false)}><b>Keep the dates they have</b><span>Anything outside the new dates goes back to Ideas</span></button>
        </div>
      </div>
      {moves && counted.length > 0 && <section className="note"><h3>Moves {when}</h3><Rows rows={counted.map(([label, n, say]) => ({ label, value: say(n) }))} /></section>}
      {ideas.length > 0 && <section className="note off"><h3>{ideas.length === 1 ? "1 thing goes" : `${ideas.length} things go`} back to Ideas</h3><ul>{ideas.slice(0, 5).map((i) => <li key={i.id}>{i.title}{m.booked.includes(i) && <>, booked for {dayText(i.day!)}</>}</li>)}{ideas.length > 5 && <li>And {ideas.length - 5} more</li>}</ul></section>}
      {moves && kept.length > 0 && <section className="note off"><h3>Stays on the same days</h3><Rows rows={kept} /><p>Change anything that's booked with whoever you booked it with.</p></section>}
    </>
  );
}
