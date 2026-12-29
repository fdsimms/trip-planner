import type { Item } from "../../shared/types.ts";
import { addDays, weekdayText } from "../../shared/dates.ts";
import { endsAfter } from "../../shared/flights.ts";
import { timeText } from "./ctx.ts";

/** A flight's facts, each on its own line. `leaves` adds when it leaves, where no column already shows it. */
export function FlightLines({ item: i, leaves, block }: { item: Item; leaves?: boolean; /** On paper, where the lines aren't gray. */ block?: boolean }) {
  if (i.kind !== "flight") return null;
  const after = endsAfter(i);
  const when = after === 0 ? "" : i.day ? ` ${weekdayText(addDays(i.day, after))}` : i.draftDay ? ` on Day ${i.draftDay + after}` : "";
  const lines = [
    i.from && i.to ? `${i.from} to ${i.to}` : i.from ? `From ${i.from}` : i.to ? `To ${i.to}` : "",
    [i.airline, i.flightNumber].filter(Boolean).join(" "),
    leaves && i.at ? `Leaves at ${timeText(i.at)}` : "",
    i.until ? `Lands${when} at ${timeText(i.until)}` : when ? `Lands${when}` : "",
  ].filter(Boolean);
  return <>{lines.map((x) => <span key={x} className={block ? "block" : "soft"}>{x}</span>)}</>;
}
