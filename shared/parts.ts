import type { Share } from "./rules.ts";
import { refundLines, refundShort, termsKnown } from "./refunds.ts";
import type { Part, Room, StayFacts, Wants } from "./types.ts";
import { WHOLE_ONLY } from "./types.ts";

// What each part of a house says to one person, and what about it isn't what they asked for. The page for looking at a
// house, the table that compares them and the planner's list all ask here, so they can't disagree.

export const PART_TITLES: Record<Part, string> = {
  around: "What's around it",
  room: "Your bedroom",
  stairs: "Stairs and showers",
  nearby: "What's nearby",
  cost: "What it costs",
};

/** The same in a list of what somebody else answered, where "your bedroom" would be the reader's. */
export const partTitle = (part: Part, name?: string): string => (part === "room" && name ? `${name}'s bedroom` : PART_TITLES[part]);

/** How a part speaks to the person it's for, or about them by `name` to a planner who's answering for them. */
const voice = (name?: string) => (name
  ? { asked: `${name} asked`, would: `${name} would`, Your: `${name}'s`, your: `${name}'s`, own: "their own", you: name, again: "We'll ask again" }
  : { asked: "You asked", would: "You'd", Your: "Your", your: "your", own: "your own", you: "you", again: "We'll ask you to look again" });
type Voice = ReturnType<typeof voice>;

/** `off`: not what they asked for. `unknown`: nobody knows yet, which people are told rather than left to assume. */
export interface Flag {
  kind: "off" | "unknown";
  title: string;
  text: string;
}
export interface PartText {
  title: string;
  lines: string[];
  flags: Flag[];
}

export const KIND_TEXT: Record<StayFacts["kind"], string> = { house: "House", apartment: "Apartment", cabin: "Cabin", hotel: "Hotel", campsite: "Campsite", unknown: "" };
const SITES: [RegExp, string][] = [[/(^|\.)airbnb\./, "Airbnb"], [/(^|\.)vrbo\.com$/, "Vrbo"], [/(^|\.)booking\.com$/, "Booking.com"]];
/** "Airbnb": what the planner typed, or else the site the listing's link is on, when it's one people know by name. "" when neither says. */
export function bookedOn(stay: Pick<StayFacts, "via" | "url">): string {
  if (stay.via) return stay.via;
  const host = URL.canParse(stay.url) ? new URL(stay.url).hostname : "";
  return SITES.find(([site]) => site.test(host))?.[1] ?? "";
}

export const MANY_STEPS = 4;

const AROUND = { town: "It's in a town.", edge: "It's at the edge of a town.", alone: "It's out on its own.", unknown: "" };
const NEIGHBORS = { next: "The nearest house is right next door.", near: "You can see other houses from it.", far: "You can't see any other houses from it.", unknown: "" };
const steps = (n: number) => (n === 0 ? "no steps" : n === 1 ? "1 step" : `${n} steps`);
export const money = (cents: number, currency: string): string => {
  if (cents < 0) return `−${money(-cents, currency)}`;
  const n = WHOLE_ONLY.includes(currency) ? Math.round(cents / 100) : cents / 100;
  const text = n.toLocaleString("en-US", Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Only dollars get the sign. Everything else goes by its letters.
  return `${currency === "CAD" || currency === "USD" ? "$" : ""}${text} ${currency}`;
};

/** Steps from outside to their bed, or null while either count is missing. */
export const stepsToBed = (stay: Pick<StayFacts, "doorSteps">, room: Room | null) => (stay.doorSteps == null || room?.steps == null ? null : stay.doorSteps + room.steps);

/** Said of whatever a planner left empty. Nobody may be looking into it, so it doesn't say that somebody is. */
const NOT_ADDED = "Nobody has added it yet.";
/** The words these flags had before. What someone answered counts for what they saw, and saying the same thing better doesn't change what they saw. */
export const asFirstSaid = (f: Flag): Flag => ({ ...f, title: / have a room yet$/.test(f.title) ? "Nobody has picked rooms yet" : f.title, text: f.text === NOT_ADDED ? "We're finding out." : f.text });

const surroundings = (stay: StayFacts, wants: Wants | null, v: Voice): Flag | null => {
  if (stay.around === "unknown") return { kind: "unknown", title: "We don't know what's around it yet", text: NOT_ADDED };
  if (wants?.around === "nature" && stay.around !== "alone")
    return { kind: "off", title: `${v.asked} for nature, not a town`, text: stay.around === "town" ? "This one is in a town." : "This one is at the edge of a town." };
  if (wants?.around === "town" && stay.around !== "town")
    return { kind: "off", title: `${v.asked} to be in a town`, text: stay.around === "alone" ? "This one is out on its own." : "This one is at the edge of a town." };
  return null;
};
const closeness = (stay: StayFacts, wants: Wants | null, v: Voice): Flag | null => {
  if (stay.neighbors === "unknown") return { kind: "unknown", title: "We don't know how close the neighbors are", text: NOT_ADDED };
  if (wants?.neighbors === "far" && stay.neighbors !== "far") return { kind: "off", title: `${v.asked} not to be close to neighbors`, text: NEIGHBORS[stay.neighbors] };
  return null;
};
const climbing = (stay: Pick<StayFacts, "doorSteps">, room: Room | null, wants: Wants | null, v: Voice): Flag | null => {
  const n = stepsToBed(stay, room);
  if (n == null) return { kind: "unknown", title: "We don't know how many steps there are", text: NOT_ADDED };
  return wants?.stairs === "few" && n >= MANY_STEPS ? { kind: "off", title: `${v.asked} for few stairs`, text: `There are ${steps(n)} from outside to ${v.your} room.` } : null;
};
const showering = (room: Room | null, wants: Wants | null, v: Voice): Flag | null => {
  if (!room || room.shower === "unknown") return { kind: "unknown", title: `We don't know who shares ${v.your} shower`, text: NOT_ADDED };
  return wants?.shower === "own" && room.shower === "shared" ? { kind: "off", title: `${v.asked} for ${v.own} shower`, text: `${v.would} share one with other people.` } : null;
};
const cancelling = (stay: StayFacts): Flag | null => {
  if (stay.cancelPolicy === "none") return { kind: "off", title: "We can't get our money back", text: "Once it's booked, cancelling doesn't return anything." };
  return termsKnown(stay) ? null : { kind: "unknown", title: "We don't know if we can cancel", text: "We may not get our money back." };
};

/** What about a room isn't what somebody asked for, for a planner who's picking who sleeps where. */
export const roomDoubts = (stay: Pick<StayFacts, "doorSteps">, room: Room, wants: Wants | null, name: string): Flag[] => [climbing(stay, room, wants, voice(name)), showering(room, wants, voice(name))].filter((f): f is Flag => f?.kind === "off");

/** `name` is whoever a planner is answering for. Without it, the part speaks to the person it's for. */
export function partText(part: Part, stay: StayFacts, room: Room | null, wants: Wants | null, mine: Share | null, name?: string): PartText {
  const v = voice(name);
  const lines: string[] = [];
  const flags: (Flag | null)[] = [];
  if (part === "around") {
    lines.push([AROUND[stay.around], NEIGHBORS[stay.neighbors]].filter(Boolean).join(" "), stay.aroundNote);
    flags.push(surroundings(stay, wants, v), closeness(stay, wants, v));
    if (stay.spot === "rough")
      flags.push({ kind: "unknown", title: "We don't have the exact address yet", text: `${v.again} once we know.` });
  } else if (part === "room") {
    if (!room) flags.push({ kind: "unknown", title: `${v.you === "you" ? "You don't" : `${v.you} doesn't`} have a room yet`, text: `${v.again} once we know which is ${name ? v.your : "yours"}.` });
    else {
      lines.push(`${v.would} be in ${room.name}.`, room.bed ? `The bed: ${room.bed}.` : "", room.note);
      if (!room.bed) flags.push({ kind: "unknown", title: "We don't know what bed it has", text: NOT_ADDED });
    }
  } else if (part === "stairs") {
    if (stay.doorSteps != null) lines.push(`There ${stay.doorSteps === 1 ? "is" : "are"} ${steps(stay.doorSteps)} at the front door.`);
    if (room?.steps != null) lines.push(room.steps ? `Then ${steps(room.steps)} up to ${v.your} room.` : `${v.Your} room is on the same floor as the front door.`);
    if (room && room.shower !== "unknown") lines.push(room.shower === "own" ? `${v.would} have ${v.own} shower.` : `${v.would} share a shower.`);
    lines.push(stay.stairsNote);
    flags.push(climbing(stay, room, wants, v), showering(room, wants, v));
  } else if (part === "nearby") {
    lines.push(stay.nearbyNote);
    if (!stay.nearby.length && !stay.nearbyNote) flags.push({ kind: "unknown", title: "We don't know what's nearby yet", text: NOT_ADDED });
  } else {
    if (!mine) flags.push({ kind: "unknown", title: "We don't know the price yet", text: NOT_ADDED });
    else {
      const { cents, nights, of, uneven } = mine;
      const span = !of ? "" : uneven && nights < of ? `, for ${nights} of the ${of} nights` : `, for ${of === 1 ? "one night" : `all ${of} nights`}`;
      lines.push(`${money(cents, stay.currency)} for ${uneven ? v.you : "each person"}${span}.`, uneven ? "It's split night by night among whoever is there." : "", mine.children ? "Children aren't counted." : "", `The whole place is ${money(stay.totalCents!, stay.currency)}.`);
    }
    lines.push(...refundLines(stay), stay.costNote);
    flags.push(cancelling(stay));
  }
  return { title: partTitle(part, name), lines: lines.filter(Boolean), flags: flags.filter((f): f is Flag => !!f) };
}

export interface Cell {
  text: string;
  flag: Flag["kind"] | null;
}
const cell = (text: string, flag: Flag | null = null): Cell => ({ text: flag?.kind === "unknown" ? "Don't know yet" : text, flag: flag?.kind ?? null });

/** One house's column in the table that compares them, for one person. */
export function compareCells(stay: StayFacts, room: Room | null, wants: Wants | null, mine: Share | null): Record<"around" | "neighbors" | "spot" | "steps" | "shower" | "cost" | "cancel", Cell> {
  const v = voice();
  return {
    around: cell({ town: "In a town", edge: "Edge of a town", alone: "On its own", unknown: "" }[stay.around], surroundings(stay, wants, v)),
    neighbors: cell({ next: "Next door", near: "In sight", far: "Out of sight", unknown: "" }[stay.neighbors], closeness(stay, wants, v)),
    spot: stay.spot === "exact" ? cell("Known") : { text: "Only the rough area", flag: "unknown" },
    steps: cell(String(stepsToBed(stay, room) || "None"), climbing(stay, room, wants, v)),
    shower: cell(room?.shower === "own" ? "Your own" : "Shared", showering(room, wants, v)),
    cost: !mine ? { text: "Don't know yet", flag: "unknown" } : cell(money(mine.cents, stay.currency)),
    cancel: cell(refundShort(stay), cancelling(stay)),
  };
}
