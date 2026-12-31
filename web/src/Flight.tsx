import type { Item } from "../../shared/types.ts";
import { addDays, shortDayText, weekdayText } from "../../shared/dates.ts";
import { arrivesWord, endsAfter, isTravel } from "../../shared/flights.ts";
import { timeText } from "./ctx.ts";

/** Where it goes and who runs it. */
const routeLines = (i: Item) => [
  i.from && i.to ? `${i.from} to ${i.to}` : i.from ? `From ${i.from}` : i.to ? `To ${i.to}` : "",
  [i.airline, i.flightNumber].filter(Boolean).join(" "),
];

/** The facts of a flight, train, bus or boat, each on its own line. `leaves` adds when it leaves, where no column already shows it. */
export function FlightLines({ item: i, leaves, under, block }: { item: Item; leaves?: boolean; /** The heading it's under, which isn't said again. */ under?: string; /** On paper, where the lines aren't gray. */ block?: boolean }) {
  if (!isTravel(i.kind)) return null;
  const arrives = `${arrivesWord(i.kind)}s`;
  const after = endsAfter(i);
  const when = after === 0 ? "" : i.day ? ` ${weekdayText(addDays(i.day, after))}` : i.draftDay ? ` on Day ${i.draftDay + after}` : "";
  const lines = [
    ...routeLines(i),
    leaves && i.at ? `Leaves at ${timeText(i.at)}` : "",
    i.until ? `${arrives}${when} at ${timeText(i.until)}` : when ? `${arrives}${when}` : "",
  ].filter((x) => x && x !== under);
  return <>{lines.map((x) => <span key={x} className={block ? "block" : "soft"}>{x}</span>)}</>;
}

/** Whether there's a time or a later day to put in a box. */
export const hasTimes = (i: Item) => isTravel(i.kind) && !!(i.at || i.until || endsAfter(i));

/** When it leaves and when it gets there, side by side, each with its own day (the owner's pick, 31 December 2026, over labeled lines). */
export function TripTimes({ item: i }: { item: Item }) {
  const after = endsAfter(i);
  const day = (n: number) => (i.day ? shortDayText(addDays(i.day, n)) : i.draftDay ? `Day ${i.draftDay + n}` : "");
  const box = (word: string, time: string | null | undefined, when: string) => (
    <span className="time"><span className="soft">{word}</span>{time && <strong>{timeText(time)}</strong>}{when && <span className="soft">{when}</span>}</span>
  );
  return (
    <span className="times">
      {i.at && box("Leaves", i.at, day(0))}
      {(i.until || after > 0) && box(`${arrivesWord(i.kind)}s`, i.until, day(after))}
    </span>
  );
}

/** Where it goes and who runs it, for under the times. `under` is the heading it's under, which isn't said again. */
export function RouteLines({ item: i, under }: { item: Item; under?: string }) {
  return <>{routeLines(i).filter((x) => x && x !== under).map((x) => <span key={x} className="soft">{x}</span>)}</>;
}
