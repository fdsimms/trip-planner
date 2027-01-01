import { addDays, timeText } from "./dates.ts";
import type { ItemKind, Leave, TripView } from "./types.ts";

/** "2 hours 40 minutes". */
export function longText(minutes: number): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return [h && `${h} ${h === 1 ? "hour" : "hours"}`, (m || !h) && `${m} ${m === 1 ? "minute" : "minutes"}`].filter(Boolean).join(" ");
}
/** A place in the words on the plan, without an airport's code: "Las Vegas (LAS)" is Las Vegas. */
export const cityOf = (words: string): string => words.replace(/\s*\([A-Z]{3}\)\s*$/, "").trim() || words;
/** What someone gets driven to, for a button. */
export const directionsText = (kind: ItemKind): string => ({ flight: "Directions to the airport", train: "Directions to the station" } as Record<string, string>)[kind] ?? "Directions";

/** A trip without where somebody sets out from, for anything that leaves their own page: the group's text, a printed plan and Claude (the owner's choice, 1 January 2027). */
export const withoutHome = <T extends Pick<TripView, "leaves" | "home" | "homeLost">>(trip: T): T => ({ ...trip, home: undefined, homeLost: undefined, leaves: trip.leaves?.filter((l) => !l.home) });
/** When one person has to leave on a day. */
export const leavesOn = (leaves: Leave[] | undefined, person: string, day: string): Leave[] => (leaves ?? []).filter((l) => l.day === day && l.who.includes(person));

/** Whether they're gone before they have to be out of the place they slept, so its own time says nothing. `leaves` are theirs that day. */
export const goneBefore = (leaves: Pick<Leave, "at" | "stayId">[], checkOutBy: string): string | undefined => { const at = leaves.filter((l) => l.stayId).map((l) => l.at).sort()[0]; return at && (!checkOutBy || at < checkOutBy) ? at : undefined; };

/** Times up to here belong to the night before in people's heads, which is how "12:15 AM Sunday" gets missed. */
export const BEFORE_DAWN = "05:00";
/** From here on, the day that matters is tomorrow. */
export const EVENING = "17:00";
/** What someone has to leave for in the middle of the night, from the evening before until it's time. `now` is the day and time where they are. */
export const leavingTonight = (leaves: Leave[] | undefined, person: string, now: { day: string; time: string }): Leave | undefined =>
  (leaves ?? []).find((l) => l.who.includes(person) && l.at < BEFORE_DAWN && ((l.day === addDays(now.day, 1) && now.time >= EVENING) || (l.day === now.day && now.time <= l.at)));
/** "Leave tonight at 12:15 AM", and once that day has come, only the time. */
export const leaveTitle = (l: Leave, now: { day: string }): string => `Leave ${l.day === now.day ? "" : "tonight "}at ${timeText(l.at)}`;
