import type { Item } from "./types.ts";

/** The furthest after it leaves that a flight can be said to land, in days. */
export const MOST_DAYS_LATER = 2;

type Times = Pick<Item, "kind" | "at" | "until"> & Partial<Pick<Item, "daysLater">>;

/** How many days after it starts something ends. A flight says so itself: it can land earlier on the clock than it left, the
 *  same day. Anything else that ends earlier than it starts runs into the next day. */
export function endsAfter(i: Times): number {
  const overnight = i.at && i.until && i.until <= i.at ? 1 : 0;
  // A copy of the trip kept on a phone from before flights said has none.
  return i.kind === "flight" ? (i.daysLater ?? overnight) : overnight;
}
