import type { TripView } from "../../shared/types.ts";
import { settleUp, type Owes } from "../../shared/costs.ts";
import { pursesOf, sharing } from "../../shared/purse.ts";
import { nameOf, names } from "./ctx.ts";

/** Who owes whom, with whoever shares money counted as one. In each, the person reading stands for whoever they share with. */
export function settled(trip: TripView) {
  const purses = pursesOf(trip.people, trip.me), all = (id: string) => sharing(purses, id);
  /** "Gus and Ivy", or "you", "You" at the start of a sentence, for the person reading. */
  const who = (id: string, start = false) => names(all(id).map((x, i) => (x === trip.me ? (start && !i ? "You" : "you") : nameOf(trip, x))));
  const mine = (o: Owes) => o.from === trip.me || o.to === trip.me;
  return { owes: settleUp(trip.costs, purses), all, who, mine, owe: (id: string) => (id === trip.me || all(id).length > 1 ? "owe" : "owes") };
}
