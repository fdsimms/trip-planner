import type { Item, ItemKind } from "./types.ts";

/** The kinds that leave one place and arrive at another. Each has a from, a to, a company, a number and the day it arrives. */
export const TRAVELS: readonly ItemKind[] = ["flight", "train", "bus", "boat"];
export const isTravel = (kind: ItemKind) => TRAVELS.includes(kind);
/** A taxi or rideshare somebody planned. It's only for the people in it, and how long it takes isn't known, so it counts as the moment it picks them up. */
export const isTaxi = (kind: ItemKind) => kind === "taxi";

/** How many minutes before it leaves to be there. */
export const EARLY: Partial<Record<ItemKind, number>> = { flight: 120, boat: 45, train: 20, bus: 20 };

/** What arriving is called: a flight lands, and the rest arrive. */
export const arrivesWord = (kind: ItemKind) => (kind === "flight" ? "Land" : "Arrive");

/** Where it goes and who runs it. */
export const routeLines = (i: Pick<Item, "from" | "to" | "airline" | "flightNumber">): string[] => [
  i.from && i.to ? `${i.from} to ${i.to}` : i.from ? `From ${i.from}` : i.to ? `To ${i.to}` : "",
  [i.airline, i.flightNumber].filter(Boolean).join(" "),
];

/** Said of something else on the plan at the same time. */
export const duringText = (kind: ItemKind) => `During your ${{ flight: "flight", train: "train ride", bus: "bus ride", boat: "boat ride" }[kind as string] ?? "trip"}`;

/** The furthest after it leaves that one can be said to arrive, in days. */
export const MOST_DAYS_LATER = 2;

type Times = Pick<Item, "kind" | "at" | "until"> & Partial<Pick<Item, "daysLater">>;

/** How many days after it starts something ends. Something that travels says so itself: it can arrive earlier on the clock than it
 *  left, the same day. Anything else that ends earlier than it starts runs into the next day. */
export function endsAfter(i: Times): number {
  const overnight = i.at && i.until && i.until <= i.at ? 1 : 0;
  // A copy of the trip kept on a phone from before they said has none.
  return isTravel(i.kind) ? (i.daysLater ?? overnight) : overnight;
}
