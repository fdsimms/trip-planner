import type { Item } from "../../shared/types.ts";
import { addDays, weekdayText } from "../../shared/dates.ts";
import { arrivesWord, endsAfter, isTravel } from "../../shared/flights.ts";
import { timeText } from "./ctx.ts";

/** The facts of a flight, train, bus or boat, each on its own line. `leaves` adds when it leaves, where no column already shows it. */
export function FlightLines({ item: i, leaves, under, block }: { item: Item; leaves?: boolean; /** The heading it's under, which isn't said again. */ under?: string; /** On paper, where the lines aren't gray. */ block?: boolean }) {
  if (!isTravel(i.kind)) return null;
  const arrives = `${arrivesWord(i.kind)}s`;
  const after = endsAfter(i);
  const when = after === 0 ? "" : i.day ? ` ${weekdayText(addDays(i.day, after))}` : i.draftDay ? ` on Day ${i.draftDay + after}` : "";
  const lines = [
    i.from && i.to ? `${i.from} to ${i.to}` : i.from ? `From ${i.from}` : i.to ? `To ${i.to}` : "",
    [i.airline, i.flightNumber].filter(Boolean).join(" "),
    leaves && i.at ? `Leaves at ${timeText(i.at)}` : "",
    i.until ? `${arrives}${when} at ${timeText(i.until)}` : when ? `${arrives}${when}` : "",
  ].filter((x) => x && x !== under);
  return <>{lines.map((x) => <span key={x} className={block ? "block" : "soft"}>{x}</span>)}</>;
}
