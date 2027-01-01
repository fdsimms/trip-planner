import { addDays } from "./dates.ts";
import { endsAfter, isTaxi, isTravel } from "./flights.ts";
import { goesTo, isFor, moves, stopLegs, type Leg } from "./legs.ts";
import { inOrder, isIdea, isSkipped, sameTime, yourDay } from "./rules.ts";
import { aboard, carFor, going, HOW_OF, type Going } from "./travel.ts";
import { WAYS, type Away, type Car, type How, type Item, type Stop, type Travel, type Way } from "./types.ts";

// The Travel page: everything that gets someone somewhere, once, where it belongs, with who's on it.

/** A flight, train, bus, boat, drive, taxi or rental on the plan, or what people have said about getting there or home. */
export interface Ride<P> {
  key: string;
  /** What it is on the plan. Without it, it's what people said. */
  item?: Item;
  how?: How;
  /** The car they're in together. */
  car?: Car;
  /** The day it leaves, or for what people said, the day they get there or go. */
  day: string | null;
  at: string | null;
  people: P[];
  /** What they said about it, each by whose it is. */
  notes: { id: string; text: string }[];
}
export interface TravelPart<P> {
  key: string;
  title: string;
  /** When all of it is on one day, that day, and otherwise the day it's due. */
  day: string | null;
  /** Getting there or going home, which each person says. What's between two stops has none. */
  way?: Way;
  leg?: Leg;
  rides: Ride<P>[];
  /** Who hasn't said how, and isn't on anything here. */
  quiet: P[];
  /** This has what's on the plan for `me` for getting there or going home, so it's where they say it's another way. */
  another?: Way;
}

type Someone = Away & { id: string };
type Trip<P> = { startsOn: string | null; endsOn: string | null; draftDays?: number; items: Item[]; people: P[]; stops?: Stop[]; /** A copy kept on a phone from before has neither. */ travel?: Travel[]; cars?: Car[] };

/** Everything on the Travel page, in the order it happens. `around` is what's neither getting there, between two stops, nor going home. */
export function travelParts<P extends Someone>(trip: Trip<P>, me: string): { parts: TravelPart<P>[]; around: Ride<P>[] } {
  const { startsOn, endsOn, people } = trip;
  const legs = stopLegs(trip.stops, endsOn);
  const planned = trip.items.filter((i) => !isIdea(i) && !isSkipped(i) && (moves(i.kind) || i.kind === "car" || isTaxi(i.kind)));
  const lands = (i: Item) => (isTravel(i.kind) ? addDays(i.day!, endsAfter(i)) : i.day!);
  // Words to sort by. A connection over the date line leaves at an earlier time than the flight it comes after, and is still after it.
  const order = new Map<Item, string>();
  inOrder(trip.items).reduce<{ on: string; key: string }>((last, i) => {
    const on = i.day ?? String(i.draftDay).padStart(3, "0"), own = `${on} ${i.at ?? "99:99"}`, key = on === last.on && own < last.key ? `${last.key}+` : own;
    order.set(i, key);
    return { on, key };
  }, { on: "", key: "" });
  const leaves = (i: Item) => order.get(i)!;
  // On a trip of one day there's no telling the way there from the way home.
  const oneDay = !!startsOn && startsOn === endsOn;
  /** Whether something without a date for its way is on the trip's first day, or its last. */
  const atEdge = (i: Item, way: Way) => {
    if (startsOn) return !oneDay && [i.day, lands(i)].includes(way === "there" ? startsOn : endsOn);
    return way === "there" ? i.draftDay === 1 : i.draftDay! > 1 && i.draftDay === trip.draftDays;
  };

  /** How someone gets there or home, and what on the plan that is: what it was read off, or what they've said in their own words. With a connection, it's all of it. */
  const wayOf = (p: P, way: Way): { said: Going; one?: Item; items: Item[] } | undefined => {
    const said = going(trip, p, way);
    if (!said) return;
    const there = way === "there", on = aboard(trip.items, p), own = there ? p.arrives : p.leaves;
    const same = (i: Item) => {
      const [day, other, at] = there ? [lands(i), i.day, i.until] : [i.day, lands(i), i.at];
      // Until they say which day, an overnight one counts by either.
      return HOW_OF[i.kind] === said.how && (day === said.day || (!own && other === said.day)) && (!said.at || said.at === at);
    };
    const one = said.from ?? on.find(same);
    return { said, one, items: one ? on.filter((i) => i === one || (there ? leaves(i) < leaves(one) : leaves(i) > leaves(one))) : [] };
  };
  const ways = new Map(people.map((p) => [p, { there: wayOf(p, "there"), home: wayOf(p, "home") }]));
  const isOn = (i: Item, p: P): boolean => {
    const own = ways.get(p)!;
    if (WAYS.some((w) => own[w]?.items.includes(i))) return true;
    const day = trip.items.filter((o) => (i.day ? o.day === i.day : o.draftDay === i.draftDay));
    if (!yourDay(day, p, people).mine.includes(i)) return false;
    if (i.in.length || !isTravel(i.kind)) return !i.in.length || i.in.includes(p.id);
    // Two at the same time are a choice, so they're on neither until they say, and coming another way is instead of what's on the plan that day.
    if (day.some((o) => o !== i && isTravel(o.kind) && !o.in.length && !o.out.includes(p.id) && sameTime(i, o))) return false;
    return !WAYS.some((w) => own[w] && !own[w]!.one && (startsOn ? !oneDay && [i.day, lands(i)].includes(own[w]!.said.day) : atEdge(i, w)));
  };
  const onIt = new Map(planned.map((i) => [i, people.filter((p) => isOn(i, p))]));

  /** Where something on the plan goes: only ever one place. */
  const placeOf = (i: Item): string => {
    const to = legs.find((l) => goesTo(l, i));
    if (to) return to.key;
    if (!moves(i.kind)) return "around";
    const first = legs[0]?.key ?? "there";
    if (people.some((p) => ways.get(p)!.there?.items.includes(i))) return first;
    if (people.some((p) => ways.get(p)!.home?.items.includes(i))) return "home";
    if (legs.length) { const fits = legs.filter((l) => isFor(l, i)); return (fits.find((l) => l.day === i.day || l.day === lands(i)) ?? fits[0])?.key ?? "around"; }
    // Nobody has it as their way, so it goes by its day, unless whoever is on it gets there or home on something else.
    return isTravel(i.kind) ? (WAYS.find((w) => atEdge(i, w) && !onIt.get(i)!.some((p) => ways.get(p)![w])) ?? "around") : "around";
  };
  const place = new Map(planned.map((i) => [i, placeOf(i)]));
  const ofPlan = (i: Item): Ride<P> => ({ key: i.id, item: i, day: i.day, at: i.at, people: onIt.get(i)!, notes: people.flatMap((p) => WAYS.flatMap((w) => { const own = ways.get(p)![w]; return own?.one === i && own.said.note ? [{ id: p.id, text: own.said.note }] : []; })) });
  const found = (key: string) => planned.filter((i) => place.get(i) === key).sort((a, b) => leaves(a).localeCompare(leaves(b))).map(ofPlan);

  const part = (key: string, title: string, due: string | null, way?: Way, leg?: Leg): TravelPart<P> => {
    const rides = found(key);
    for (const p of way ? people : []) {
      const own = ways.get(p)![way!];
      if (!own || own.one) continue;
      const { day, at, how, note } = own.said, car = carFor(trip, p.id, way!, how), notes = note ? [{ id: p.id, text: note }] : [];
      // Whoever is in the same car gets there with it, whichever of them said the time.
      const same = rides.find((r) => !r.item && r.day === day && (car ? r.car === car && (r.at === at || !r.at || !at) : !r.car && r.how === how && r.at === at));
      if (same) { same.people[car?.driver === p.id ? "unshift" : "push"](p); same.notes.push(...notes); same.at ??= at; }
      else rides.push({ key: `${way} ${p.id}`, how, car, day, at, people: [p], notes });
    }
    // On the way there, what counts is when each gets there. Otherwise it's when it leaves.
    const when = (r: Ride<P>) => (r.item ? (way === "there" && r.item.day ? `${lands(r.item)} ${r.item.until ?? r.item.at ?? "99:99"}` : leaves(r.item)) : `${r.day ?? "000"} ${r.at ?? "99:99"}`);
    rides.sort((a, b) => when(a).localeCompare(when(b)));
    const traveling = (p: P) => rides.some((r) => r.people.includes(p)) || (oneDay && planned.some((i) => isTravel(i.kind) && onIt.get(i)!.includes(p)));
    const mine = people.find((p) => p.id === me);
    return {
      key, title, way, leg, rides, day: rides.length && rides.every((r) => r.day === rides[0]!.day) ? rides[0]!.day : due,
      quiet: way ? people.filter((p) => !ways.get(p)![way] && !traveling(p)) : [],
      another: mine && WAYS.find((w) => {
        // The first of it on the way there, and the last on the way home.
        const own = [...(ways.get(mine)![w]?.items ?? [])].sort((a, b) => leaves(a).localeCompare(leaves(b))).at(w === "there" ? 0 : -1);
        return !!own && place.get(own) === key;
      }),
    };
  };
  const parts = legs.length
    ? legs.map((l, n) => part(l.key, l.title, l.day, n === 0 ? "there" : n === legs.length - 1 ? "home" : undefined, l))
    : [part("there", "Getting there", startsOn, "there"), part("home", "Going home", endsOn, "home")];
  // A move between two stops with nothing for it is worth saying. There's nothing to say about a way there that everyone has from somewhere else.
  return { parts: parts.filter((p) => !p.way || p.rides.length || p.quiet.length), around: found("around") };
}
