// On Home, when it's the last chance to find a souvenir. Only its own person sees it, so it isn't in what planners are told or send.
import { inWords, lastChance } from "../../shared/souvenirs.ts";
import { names, useTrip } from "./ctx.ts";

/** As many as are named before the rest are counted. */
const NAMED = 3;

export function LastChance() {
  const { trip, there } = useTrip();
  const found = lastChance(trip, there.day);
  if (!found) return null;
  const { title, items } = found;
  const said = items.length > NAMED ? [...items.slice(0, NAMED).map(inWords), `${items.length - NAMED} more`] : items.map(inWords);
  return (
    <section className="note off" aria-label="Souvenirs">
      <b>{title}</b>
      <p>Still looking for {names(said)}.</p>
      <a className="btn" href={`#/t/${trip.id}/packing/souvenirs${items.every((s) => !s.mine) ? "/all" : ""}`}>See souvenirs</a>
    </section>
  );
}
