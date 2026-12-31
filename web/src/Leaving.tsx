import type { Item, Leave } from "../../shared/types.ts";
import { timeText, weekdayText } from "../../shared/dates.ts";
import { cityOf, directionsText, leaveTitle, leavingTonight, longText } from "../../shared/leaving.ts";
import { directions, useTrip } from "./ctx.ts";
import { Credit } from "./Credit.tsx";
import { Icon } from "./ui.tsx";

/** When to leave, as a line of its own in the day (the owner's choice, 31 December 2026, over one more line under the flight). */
export function LeaveRow({ leave: l, state, next, onOpen }: { leave: Leave; state: string; next: boolean; onOpen: () => void }) {
  return (
    <li className={state}><button type="button" className="line" onClick={onOpen}>
      <span className="dot drive"><Icon name="drive" size={20} /></span>
      <span className="grow"><b>Leave for {l.to}</b><span className="soft">About {longText(l.minutes)} of driving</span>{next && <span className="tag next">Next</span>}</span>
      <time className="edge"><span className="soft">by</span> {timeText(l.at)}</time>
    </button></li>
  );
}

/** On Home from the evening before, when it's the middle of the night that they have to leave. Before midnight, what's for tomorrow says it (Tomorrow.tsx). */
export function LeavingTonight() {
  const { trip, me, there } = useTrip();
  const l = leavingTonight(trip.leaves, me.id, there), i = trip.items.find((x) => x.id === l?.itemId);
  if (!l || !i) return null;
  return (
    <section className="call"><h2>{leaveTitle(l, there)}</h2>
      <div><p>Your {i.kind} leaves {cityOf(l.to)} at {timeText(i.at!)}.</p><p>It's about {longText(l.minutes)} of driving.</p></div>
      <a className="btn dark" href={directions(l.point)} target="_blank" rel="noreferrer">{directionsText(i.kind)}</a>
      <Credit />
    </section>
  );
}

/** When to leave for something, on its own sheet, or for a planner why that isn't known. */
export function LeaveBy({ item: i }: { item: Item }) {
  const { trip, me } = useTrip();
  const l = trip.leaves?.find((x) => x.itemId === i.id && x.who.includes(me.id)), why = trip.unsure?.[i.id];
  if (!l) return why ? <p className="soft">{why}</p> : null;
  return (
    <section className="stack tight">
      <h2>Leave by {timeText(l.at)}{l.day !== i.day && <span className="block">{weekdayText(l.day)}</span>}</h2>
      <div><p>From {l.from}</p><p>About {longText(l.minutes)} of driving</p></div>
      <div className="row"><a className="btn" href={directions(l.point)} target="_blank" rel="noreferrer">{directionsText(i.kind)}</a></div>
      <Credit />
    </section>
  );
}
