// Presents to bring home and things to remember a trip by. Someone's own, presents included, are only theirs to see. The group's are everyone's,
// and someone says they'll get each one.
import { addDays } from "./dates.ts";
import type { Souvenir, TripView } from "./types.ts";

/** One of the group's whose getter isn't coming anymore, and nobody has taken over. */
export const nobodyGets = (s: Pick<Souvenir, "mine" | "getBy" | "leftBy">): boolean => !s.mine && !s.getBy && !!s.leftBy;
/** Whether it's this person's to find, and they haven't yet. */
export const toFind = (s: Pick<Souvenir, "mine" | "getBy" | "got">, me: string): boolean => !s.got && (s.mine || s.getBy === me);

/** In a sentence: "Green tea for Mom", "Something for Mom", "A small print". */
export const inWords = (s: Pick<Souvenir, "who" | "what">): string => (s.who ? `${s.what || "something"} for ${s.who}` : s.what);

/**
 * What to say on Home when it's the last chance to find something: everything still to find on the trip's last two days, and what has to come from a
 * stop on the last day there. Something from a stop that's been left can't be found anymore, so it isn't said.
 */
export function lastChance(trip: Pick<TripView, "me" | "startsOn" | "endsOn" | "stops" | "souvenirs">, today: string): { title: string; items: Souvenir[] } | null {
  const { startsOn, endsOn } = trip;
  if (!startsOn || !endsOn || today < startsOn || today > endsOn) return null;
  const mine = trip.souvenirs.filter((s) => toFind(s, trip.me));
  const stop = (id: string | null) => trip.stops?.find((s) => s.id === id);
  const leaving = trip.stops?.find((s) => s.lastDay === today);
  const [title, items] = today >= addDays(endsOn, -1)
    ? [today === endsOn ? "Last day of the trip" : "Going home tomorrow", mine.filter((s) => (stop(s.stopId)?.lastDay ?? today) >= today)]
    : [leaving ? `Last day in ${leaving.name}` : "", leaving ? mine.filter((s) => s.stopId === leaving.id) : []];
  return items.length ? { title, items } : null;
}
