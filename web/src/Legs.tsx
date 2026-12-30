import { weekdayText } from "../../shared/dates.ts";
import { onLeg, stopLegs, type Leg } from "../../shared/legs.ts";
import { stillToBook } from "../../shared/remind.ts";
import { useTrip } from "./ctx.ts";
import { Icon } from "./ui.tsx";

/** Every move the stops call for, with what's on the plan for it. */
export function Legs({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: (leg: Leg) => void }) {
  const { trip, planner, there } = useTrip();
  const legs = stopLegs(trip.stops);
  if (!legs.length) return null;
  return (
    <section><h2>The legs</h2>
      <ul className="rows">
        {legs.map((l) => {
          const has = onLeg(l, trip.items);
          if (!has.length) {
            const words = <><span className="dot"><Icon name="travel" size={20} /></span><span className="grow"><b>{l.title}</b><span className="soft">{weekdayText(l.day)}</span><span className="soft">Nothing added yet</span></span></>;
            return <li key={l.key}>{planner ? <button type="button" className="line wraps" onClick={() => onAdd(l)}>{words}<span className="see">Add</span></button> : <div className="line">{words}</div>}</li>;
          }
          return has.map((i) => (
            <li key={`${l.key} ${i.id}`}><button type="button" className={`line wraps ${i.status}`} onClick={() => onOpen(i.id)}>
              <span className={`dot ${i.kind}`}><Icon name={i.kind} size={20} /></span>
              <span className="grow"><b>{l.title}</b><span className="soft">{weekdayText(i.day!)}</span><span className="soft">{i.title}</span></span>
              {stillToBook(i, there.day) ? <span className="tag no">To book</span> : <Icon name="next" />}
            </button></li>
          ));
        })}
      </ul>
    </section>
  );
}
