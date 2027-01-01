import { same } from "./edits.ts";
import { staysHere } from "./rules.ts";
import { money } from "./parts.ts";
import { stopOn } from "./stops.ts";
import type { Person, StayFacts, Stop, StopWants, TripView, Wants } from "./types.ts";

// What someone wants in a place to stay. They answer once for the whole trip, and can change it for one stop, since a city and a week by the sea
// aren't the same (the owner's choice, 30 December 2026, over a switch and answering one stop at a time).

export const WANT_KEYS = ["around", "neighbors", "stairs", "shower", "spend"] as const;

type Where = Pick<StayFacts, "checkIn" | "town">;
/** The stop a place is at: the one its first night is part of. A place with no days yet goes by its town's name. */
export function stopOfStay(stay: Where, stops: Stop[] | undefined): Stop | undefined {
  const byDay = stay.checkIn ? stopOn(stops, stay.checkIn) : undefined;
  if (byDay) return byDay;
  const town = stay.town.trim().toLowerCase();
  const named = town ? (stops ?? []).filter((s) => town.includes(s.name.trim().toLowerCase())) : [];
  // The same city twice on one trip could be either.
  return named.length === 1 ? named[0] : undefined;
}

/** What someone wants in this place: what they said for everywhere, with what they changed for its stop. Everything that checks a place goes through this. */
export function wantsAt(wants: Wants | null, stay: Where, stops: Stop[] | undefined): Wants | null {
  if (!wants) return null;
  const { at, ...everywhere } = wants, stop = stopOfStay(stay, stops);
  return { ...everywhere, ...(stop ? at?.[stop.id] : undefined) };
}

/** Only what isn't the same as everywhere. */
export const onlyDifferent = (everywhere: Partial<Wants>, there: StopWants | undefined): StopWants =>
  Object.fromEntries(WANT_KEYS.filter((k) => there?.[k] && !same(there[k], everywhere[k])).map((k) => [k, there![k]]));

/** The stops to ask about. One where they have a booked place is settled, and with one stop left there's nothing for it to be different from, unless they've already said. */
export function stopsToAsk(trip: Pick<TripView, "stops" | "stays">, person: Person, wants: Partial<Wants> | null = person.wants): Stop[] {
  const open = (trip.stops ?? []).filter((stop) => !trip.stays.some((s) => s.booked && staysHere(s, person) && stopOfStay(s, trip.stops)?.id === stop.id));
  return open.length > 1 ? open : open.filter((s) => Object.keys(onlyDifferent(wants ?? {}, wants?.at?.[s.id])).length > 0);
}

const SAID = {
  around: { nature: "Nature, not a town", town: "In a town", either: "In a town or not, either is fine" },
  neighbors: { far: "Not close to other houses", fine: "Neighbors are fine" },
  stairs: { few: "As few stairs as possible", fine: "Stairs are fine" },
  shower: { own: "My own shower", fine: "Sharing a shower is fine" },
  spend: { any: "Any price is fine", private: "I'd rather not say what I can spend" },
} as const;
/** What's different at a stop, a line for each, said so that it makes sense with no question above it. `theirs` is for somebody else's. */
export const differsText = (there: StopWants, theirs: boolean): string[] =>
  WANT_KEYS.flatMap((k) => {
    const v = there[k], said = v && (typeof v === "object" ? `Up to ${money(v.max, v.currency)} a night` : (SAID[k] as Record<string, string>)[v]);
    return said ? [theirs ? said.replace("My own", "Their own").replace(/^I'd rather not say what I /, "Would rather not say what they ") : said] : [];
  });
