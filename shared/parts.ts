import type { Share } from "./rules.ts";
import { refundShort, termsKnown } from "./refunds.ts";
import { allowedAt, notUnder, weightText, type PetGroup } from "./pets.ts";
import type { Rates } from "./rates.ts";
import { beside, maxOf, perNight } from "./spend.ts";
import type { Part, Room, StayFacts, Wants } from "./types.ts";
import { WHOLE_ONLY } from "./types.ts";

// What the parts of a place are called, and what about it isn't what somebody asked for. The page for looking at a place (facts.ts), the table that
// compares them and the planner's list all ask here, so they can't disagree.

const PART_TITLES: Record<Part, string> = {
  around: "What's around it",
  room: "Your bedroom",
  stairs: "Stairs and showers",
  nearby: "What's nearby",
  pets: "Your pet",
  cost: "What it costs",
};
/** A hotel is one page (hotel.ts), with its own words for where it is and the room. */
const HOTEL_TITLES: Partial<Record<Part, string>> = { around: "Where it is", room: "Your room" };

/** `name` is for a list of what somebody else answered, where "your bedroom" would be the reader's. */
export function partTitle(part: Part, kind: StayFacts["kind"], name?: string): string {
  const title = (kind === "hotel" && HOTEL_TITLES[part]) || PART_TITLES[part];
  return name ? title.replace(/^Your\b/, `${name}'s`) : title;
}

/** `off`: not what they asked for. `unknown`: nobody knows yet, which people are told rather than left to assume. */
export type Is = "off" | "unknown" | null;

export const KIND_TEXT: Record<StayFacts["kind"], string> = { house: "House", apartment: "Apartment", cabin: "Cabin", hotel: "Hotel", campsite: "Campsite", unknown: "" };
const SITES: [RegExp, string][] = [[/(^|\.)airbnb\./, "Airbnb"], [/(^|\.)vrbo\.com$/, "Vrbo"], [/(^|\.)booking\.com$/, "Booking.com"]];
/** "Airbnb": what the planner typed, or else the site the listing's link is on, when it's one people know by name. "" when neither says. */
export function bookedOn(stay: Pick<StayFacts, "via" | "url">): string {
  if (stay.via) return stay.via;
  const host = URL.canParse(stay.url) ? new URL(stay.url).hostname : "";
  return SITES.find(([site]) => site.test(host))?.[1] ?? "";
}

export const MANY_STEPS = 4;

/** In the table and on the page alike. "" while nobody knows. */
export const AROUND = { town: "In a town", edge: "Edge of a town", alone: "On its own", unknown: "" };
export const CLOSE = { next: "Next door", near: "In sight", far: "Out of sight", unknown: "" };
export const steps = (n: number) => (n === 1 ? "1 step" : `${n} steps`);
export const money = (cents: number, currency: string): string => {
  if (cents < 0) return `−${money(-cents, currency)}`;
  const n = WHOLE_ONLY.includes(currency) ? Math.round(cents / 100) : cents / 100;
  const text = n.toLocaleString("en-US", Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Only dollars get the sign. Everything else goes by its letters.
  return `${currency === "CAD" || currency === "USD" ? "$" : ""}${text} ${currency}`;
};

/** "$120", where what it's in is said beside it. Only dollars have a sign, so everything else keeps its letters. */
export const short = (cents: number, currency: string): string => money(cents, currency).replace(/^(\$.*) [A-Z]{3}$/, "$1");

/** Steps from outside to their bed, or null while either count is missing. */
export const stepsToBed = (stay: Pick<StayFacts, "doorSteps">, room: Room | null) => (stay.doorSteps == null || room?.steps == null ? null : stay.doorSteps + room.steps);

/** Said of whatever a planner left empty. Nobody may be looking into it, so it doesn't say that somebody is. */
export const NOT_ADDED = "Nobody has added it yet.";

export const surroundings = (stay: Pick<StayFacts, "around">, wants: Wants | null): Is =>
  stay.around === "unknown" ? "unknown" : (wants?.around === "nature" && stay.around !== "alone") || (wants?.around === "town" && stay.around !== "town") ? "off" : null;
export const closeness = (stay: Pick<StayFacts, "neighbors">, wants: Wants | null): Is => (stay.neighbors === "unknown" ? "unknown" : wants?.neighbors === "far" && stay.neighbors !== "far" ? "off" : null);
export const climbing = (stay: Pick<StayFacts, "doorSteps">, room: Room | null, wants: Wants | null): Is => {
  const n = stepsToBed(stay, room);
  return n == null ? "unknown" : wants?.stairs === "few" && n >= MANY_STEPS ? "off" : null;
};
export const showering = (room: Room | null, wants: Wants | null): Is => (!room || room.shower === "unknown" ? "unknown" : wants?.shower === "own" && room.shower === "shared" ? "off" : null);
/** Whether somebody's own part is more than they can spend. It isn't known without a price and dates, or in another currency while there are no rates. */
export const costing = (stay: Pick<StayFacts, "currency">, wants: Wants | null, mine: Share | null, rates: Rates | null): Is => {
  if (!maxOf(wants?.spend)) return null;
  const b = beside(wants?.spend, mine, stay.currency, rates);
  return !b || b.at == null ? "unknown" : b.over ? "off" : null;
};
/** Whether it's known where a place is. A hotel's address is always its real one. A house's can be the rough area, until it's booked. */
export const isPlaced = (stay: Pick<StayFacts, "spot" | "kind" | "address">): boolean => stay.spot === "exact" || (stay.kind === "hotel" && !!stay.address);
export const cancelling = (stay: StayFacts): Is => (stay.cancelPolicy === "none" ? "off" : termsKnown(stay) ? null : "unknown");

/** What about a room isn't what somebody asked for, for a planner who's picking who sleeps where. */
export const roomDoubts = (stay: Pick<StayFacts, "doorSteps">, room: Room, wants: Wants | null, name: string): { title: string; text: string }[] => [
  ...(climbing(stay, room, wants) === "off" ? [{ title: `${name} asked for few stairs`, text: `There are ${steps(stepsToBed(stay, room)!)} from outside to ${name}'s room.` }] : []),
  ...(showering(room, wants) === "off" ? [{ title: `${name} asked for their own shower`, text: `${name} would share one with other people.` }] : []),
];

export interface Cell {
  text: string;
  flag: Is;
}
export const UNKNOWN = "Don't know yet";
const cell = (text: string, flag: Is = null): Cell => ({ text: flag === "unknown" ? UNKNOWN : text, flag });

/** Whether some pets can stay, in the same table. */
export function petCell(stay: Pick<StayFacts, "pets" | "petFeeCents" | "petLimit" | "currency">, g: PetGroup): Cell {
  const is = allowedAt(stay, g), weight = notUnder(stay, g);
  if (weight.some((x) => x.over)) return { text: "Over the weight limit", flag: "off" };
  if (weight.length) return { text: `Allowed up to ${weightText(stay.petLimit!)}`, flag: "unknown" };
  if (is !== "yes") return is ? { text: "Not allowed", flag: "off" } : { text: UNKNOWN, flag: "unknown" };
  return stay.petFeeCents == null ? { text: "Allowed, but we don't know the fee", flag: "unknown" } : { text: stay.petFeeCents ? `Allowed, for ${money(stay.petFeeCents, stay.currency)}` : "Allowed, with no fee", flag: null };
}

/** One house's column in the table that compares them, for one person. */
export function compareCells(stay: StayFacts, room: Room | null, wants: Wants | null, mine: Share | null, rates: Rates | null): Record<"around" | "neighbors" | "spot" | "steps" | "shower" | "cost" | "cancel", Cell> {
  const night = perNight(mine);
  return {
    around: cell(AROUND[stay.around], surroundings(stay, wants)),
    neighbors: cell(CLOSE[stay.neighbors], closeness(stay, wants)),
    spot: isPlaced(stay) ? cell("Known") : { text: "Only the rough area", flag: "unknown" },
    steps: cell(String(stepsToBed(stay, room) || "None"), climbing(stay, room, wants)),
    shower: cell(room?.shower === "own" ? "Your own" : "Shared", showering(room, wants)),
    // While it can't be compared with what they can spend, it's still what it costs.
    cost: !mine ? { text: UNKNOWN, flag: "unknown" } : { text: [money(mine.cents, stay.currency), night != null && mine.nights > 1 && `${short(night, stay.currency)} a night`].filter(Boolean).join("\n"), flag: costing(stay, wants, mine, rates) === "off" ? "off" : null },
    cancel: cell(refundShort(stay), cancelling(stay)),
  };
}
