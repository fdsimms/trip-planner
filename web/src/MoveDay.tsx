import type { Item } from "../../shared/types.ts";
import { daysBetween, dayText, weekdayText } from "../../shared/dates.ts";
import { useTrip } from "./ctx.ts";
import { Icon, Sheet } from "./ui.tsx";

/** Puts something on another day with one tap, beside what's already on each. Its times stay, and so does how long it runs. */
export function MoveDay({ item, onClose }: { item: Item; onClose: () => void }) {
  const { trip, act } = useTrip();
  const days = item.day ? daysBetween(trip.startsOn!, trip.endsOn!).map((day) => ({ key: day, title: weekdayText(day), here: day === item.day, on: trip.items.filter((i) => i.day === day), body: { day } }))
    : Array.from({ length: trip.draftDays }, (_, n) => n + 1).map((draftDay) => ({ key: String(draftDay), title: `Day ${draftDay}`, here: draftDay === item.draftDay, on: trip.items.filter((i) => i.draftDay === draftDay), body: { draftDay } }));
  return (
    <Sheet title={`Move ${item.title}`} unsaved={false} onClose={onClose}>
      {item.confirmation && item.day && <p className="note">This is booked for {dayText(item.day)}. Moving it here doesn't change the booking.</p>}
      <ul className="rows">{days.map((d) => {
        const words = <span className="grow"><b>{d.title}</b>{d.here ? <span className="soft">It's on this day now</span> : d.on.length ? d.on.slice(0, 3).map((i) => <span key={i.id} className="soft">{i.title}</span>) : <span className="soft">Nothing planned</span>}{!d.here && d.on.length > 3 && <span className="soft">And {d.on.length - 3} more</span>}</span>;
        return <li key={d.key}>{d.here ? <div className="line">{words}</div> : <button type="button" className="line" onClick={async () => { if (await act("PATCH", `/items/${item.id}`, d.body, `Moved to ${d.title}`)) onClose(); }}>{words}<Icon name="next" /></button>}</li>;
      })}</ul>
    </Sheet>
  );
}
