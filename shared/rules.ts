import { endsAfter, isTaxi, isTravel } from "./flights.ts";
import { addDays, asDate, dayText, daysBetween, rangeText, runs, weekdayText, timeText } from "./dates.ts";
import { PARTS, type Answer, type Away, type GivenAnswer, type Item, type Part, type Person, type Pet, type Stay, type StayFacts, type UsesApp, type Wants } from "./types.ts";
import { asked, isAsked, payers, theirOwn } from "./asked.ts";
import { allowedAt, allowedText, limitText, notUnder, petGroups, petNames, petsWith } from "./pets.ts";
import { NOT_ADDED } from "./parts.ts";
import { cityOf } from "./leaving.ts";
import { comesBack } from "./refunds.ts";

/** How far someone has got with a house. An answer about something that has changed since doesn't count. */
export interface Standing<P = Person> {
  person: P;
  left: Part[];
  worries: GivenAnswer[];
}
/** The parts someone is asked about. Whether a pet can stay is a part of its own, only for whoever is bringing one there (the owner's choice, 31 December 2026,
 *  over only saying it on the place's page). */
export const partsFor = (stay: Pick<Stay, "petPeople">, person: string): Part[] => PARTS.filter((p) => p !== "pets" || !!stay.petPeople?.includes(person));
/** What `standing` goes by. */
export type Answered = Pick<Stay, "answers" | "petPeople">;
export function standing<P extends { id: string }>(stay: Answered, person: P): Standing<P> {
  const given = stay.answers.filter((a) => a.personId === person.id && !a.stale), parts = partsFor(stay, person.id);
  return {
    person,
    left: parts.filter((p) => !given.some((a) => a.part === p)),
    worries: parts.flatMap((p) => given.filter((a) => a.part === p && a.answer !== "works")),
  };
}

// Someone can arrive late or leave early. The day they leave is one of their days, but not one of their nights.
export const hasLeft = (p: Away, day: string): boolean => !!p.leaves && p.leaves < day;
export const thereOn = (p: Away, day: string): boolean => (!p.arrives || day >= p.arrives) && !hasLeft(p, day);
export const sleepsOn = (p: Away, night: string): boolean => (!p.arrives || night >= p.arrives) && (!p.leaves || night < p.leaves);
const nightsOf = (s: Pick<StayFacts, "checkIn" | "checkOut">): string[] => (!s.checkIn || !s.checkOut || s.checkIn >= s.checkOut ? [] : daysBetween(s.checkIn, addDays(s.checkOut, -1)));

// A group can split between places. A place with nobody named is everyone's.
export const namedOn = (stay: Pick<StayFacts, "who">, person: string): boolean => !stay.who.length || stay.who.includes(person);
type Guest = Away & { id: string; app?: UsesApp };
type Nights = Pick<StayFacts, "who" | "checkIn" | "checkOut">;
/** Named on it, and there for at least one of its nights. */
export const staysHere = (stay: Nights, person: Guest): boolean => {
  const nights = nightsOf(stay);
  return namedOn(stay, person.id) && (!nights.length || nights.some((n) => sleepsOn(person, n)));
};
export const sleepers = <P extends Guest>(stay: Nights, people: P[]): P[] => people.filter((p) => staysHere(stay, p));

/** One person's part of a place's price. `uneven` when someone isn't there for every night of it. */
export interface Share {
  cents: number;
  nights: number;
  of: number;
  uneven: boolean;
  /** A child is staying too, and isn't counted. */
  children?: true;
}
/** Each night's part of the price is split among whoever is there that night, leaving out children as new costs do. Without dates, or with
 *  everyone there throughout, it's the same for each. Null while there's no price or nobody to pay it. */
export function share(stay: Nights & Pick<StayFacts, "totalCents">, people: Guest[], me: string): Share | null {
  const all = sleepers(stay, people), here = payers(all);
  if (stay.totalCents == null || !here.length) return null;
  const children = here.length < all.length ? { children: true as const } : {};
  const nights = nightsOf(stay);
  const there = nights.map((n) => here.filter((p) => sleepsOn(p, n))).filter((g) => g.length);
  if (there.every((g) => g.length === here.length)) return { cents: Math.round(stay.totalCents / here.length), nights: nights.length, of: nights.length, uneven: false, ...children };
  const mine = there.filter((g) => g.some((p) => p.id === me));
  const night = stay.totalCents / there.length;
  return { cents: Math.round(mine.reduce((sum, g) => sum + night / g.length, 0)), nights: mine.length, of: nights.length, uneven: true, ...children };
}

/** A house suits everyone once every part of it works for each person who's staying there and is asked. Silence is never a yes. */
export function everyoneHappy(stay: Answered, people: Person[]): boolean {
  return asked(people).length > 0 && asked(people).every((p) => { const s = standing(stay, p); return !s.left.length && !s.worries.length; });
}

/** How far someone has got by themselves. What a planner answered for them counts for the group (`standing`), and they're still asked. */
export const ownStanding = <P extends { id: string }>(stay: Answered, person: P): Standing<P> => standing({ answers: theirOwn(stay.answers), petPeople: stay.petPeople }, person);

/** The trip's first day, and today. */
export interface AsOf { startsOn: string | null; today: string }
/** Whether people are still asked about a place. Not once the trip has started, and not about a booked hotel once cancelling it gets nothing back (the owner's
 *  choice, 31 December 2026, over asking until everyone has answered). They can still say, on its page. While nobody knows if the money comes back, they're asked. */
export const stillAsked = (stay: StayFacts, { startsOn, today }: AsOf): boolean =>
  !(startsOn && startsOn <= today) && !(stay.checkIn && stay.checkIn <= today) && !(stay.kind === "hotel" && stay.booked && !comesBack(stay, today));

/** Places waiting for this person: shown to them, still asked about, with parts nobody has answered, or that they haven't themselves (`own`). Soonest answer first. */
export function waitingFor<S extends Stay>(stays: S[], person: Guest, own: boolean, asOf: AsOf): S[] {
  if (!isAsked(person)) return [];
  return stays
    .filter((s) => s.shown && stillAsked(s, asOf) && staysHere(s, person) && (own ? ownStanding : standing)(s, person).left.length)
    .sort((a, b) => (a.answerBy ?? "9999").localeCompare(b.answerBy ?? "9999"));
}

type Booking = Pick<StayFacts, "booked" | "checkIn" | "checkOut" | "who">;
const covers = (s: Booking, night: string) => s.booked && !!s.checkIn && !!s.checkOut && s.checkIn <= night && night < s.checkOut;

/** Where one person sleeps on a night: only a house that's booked counts, and nowhere on a night they aren't there. */
export const stayOn = <S extends Booking>(stays: S[], night: string, person: Guest): S | undefined => (sleepsOn(person, night) ? stays.find((s) => covers(s, night) && namedOn(s, person.id)) : undefined);

// Early enough that a night which ends by then still needs a bed.
const SMALL_HOURS = "04:00";
/** Whether something is on its way all night. One that lands at 1 AM still leaves them a night to sleep somewhere. */
const allNight = (i: Item, night: string): boolean => {
  if (!isTravel(i.kind) || !i.day || i.day > night) return false;
  const lands = addDays(i.day, endsAfter(i)), morning = addDays(night, 1);
  return lands > morning || (lands === morning && (!i.until || i.until >= SMALL_HOURS));
};
/** Whether someone spends the night on a plane, a train, a bus or a boat, so they need no bed. */
export function nightAboard(items: Item[], person: Guest, night: string): boolean {
  const long = items.filter((i) => allNight(i, night));
  return long.length > 0 && theirTravel(items.filter((o) => long.some((i) => i.day === o.day)), person).some((i) => long.includes(i));
}

type Beds<S> = { stays: S[]; items: Item[] };
/** Where someone goes to bed on a day. Nowhere on a night they're on a plane, even when a room is booked for it. */
export const bedOn = <S extends Booking>(trip: Beds<S>, person: Guest, day: string): S | undefined => (nightAboard(trip.items, person, day) ? undefined : stayOn(trip.stays, day, person));
/** Where they wake up on a day, which is what they check out of when they go to bed somewhere else. When they're off to a night on a plane and the room is theirs
 *  until the next day, they can go whenever they like, so there's no time to be out by. */
export function wokeIn<S extends Booking & Pick<StayFacts, "checkOutBy">>(trip: Beds<S>, person: Guest, day: string): S | undefined {
  const s = bedOn(trip, person, addDays(day, -1));
  return s?.checkOut && s.checkOut > day && nightAboard(trip.items, person, day) ? { ...s, checkOutBy: "" } : s;
}

type Booked = { startsOn: string | null; endsOn: string | null; people: (Guest & { name: string })[]; stays: Booking[]; items: Item[] };
export const tripNights = (trip: Pick<Booked, "startsOn" | "endsOn">) => (!trip.startsOn || !trip.endsOn || trip.startsOn >= trip.endsOn ? [] : daysBetween(trip.startsOn, addDays(trip.endsOn, -1)));
/** Whether someone is there on a night with nothing booked for them and isn't traveling through it. */
export const nowhereToSleep = (trip: Pick<Booked, "stays" | "items">, person: Guest, night: string): boolean => sleepsOn(person, night) && !stayOn(trip.stays, night, person) && !nightAboard(trip.items, person, night);
/** Someone's nights with nowhere to sleep, from this one to the end of the trip. */
export const noBedFrom = (trip: Pick<Booked, "startsOn" | "endsOn" | "stays" | "items">, person: Guest, night: string): string[] => tripNights(trip).filter((n) => n >= night && nowhereToSleep(trip, person, n));
/** The night someone is in. After midnight they're still up, or on their way to the place they had for the night before, or looking for one, so it's that night until
 *  the small hours are over. On a plane all night, it's the next one. */
export const nightNow = (trip: Pick<Booked, "startsOn" | "endsOn" | "stays" | "items">, person: Guest, now: { day: string; time: string }): string => {
  const before = addDays(now.day, -1);
  return now.time < SMALL_HOURS && (stayOn(trip.stays, before, person) || noBedFrom(trip, person, before)[0] === before) ? before : now.day;
};
const noBed = <P extends Guest>(trip: Pick<Booked, "stays" | "items"> & { people: P[] }, night: string) => trip.people.filter((p) => nowhereToSleep(trip, p, night));
const anyBed = (trip: Booked, night: string) => trip.people.some((p) => stayOn(trip.stays, night, p));

/** The trip's nights with nothing booked for anyone. When only some have a place, that's `leftOut`. */
export const openNights = (trip: Booked): string[] => tripNights(trip).filter((n) => !anyBed(trip, n) && noBed(trip, n).length);
/** Who has nowhere to sleep on nights when others do, with those who are missing the same nights together. */
export function leftOut<P extends Guest & { name: string }>(trip: Omit<Booked, "people"> & { people: P[] }): { people: P[]; nights: string[] }[] {
  const nights = tripNights(trip).filter((n) => anyBed(trip, n)).map((n) => ({ n, without: noBed(trip, n) }));
  const out: { people: P[]; nights: string[] }[] = [];
  for (const p of trip.people) {
    const theirs = nights.filter((x) => x.without.includes(p)).map((x) => x.n);
    const same = out.find((o) => o.nights.join() === theirs.join());
    if (same) same.people.push(p);
    else if (theirs.length) out.push({ people: [p], nights: theirs });
  }
  return out;
}

/** Something a planner should check. `text` says it in one sentence, for Claude. The app shows it in parts: what's wrong, the places or
 *  things it's about one to a line, and the people, by id. */
export type Problem = { text: string; title: string; facts: string[]; who: string[] };

/** Booked places that don't add up: one that's hidden from everyone who'd sleep there, someone in two on the same night or in none while others have one, nights that aren't part of the trip, people with no room, and pets that can't stay or that nobody has asked about. */
export function stayProblems(trip: Omit<Booked, "stays"> & { pets?: Pet[]; stays: (Booking & Pick<Stay, "id" | "title" | "shown" | "pets" | "petLimit"> & { rooms: { people: string[] }[] })[] }): (Problem & { stayId: string })[] {
  const booked = trip.stays.filter((s) => s.booked);
  const out = booked.flatMap((s, n) => {
    const out: Problem[] = [];
    const { checkIn, checkOut } = s;
    const here = sleepers(s, trip.people);
    if (!s.shown) out.push({ text: `${s.title} is booked, but only planners can see it.`, title: "Booked, but only planners can see it", facts: [s.title], who: [] });
    if (checkIn && checkOut) {
      for (const o of booked.slice(n + 1)) {
        if (!o.checkIn || !o.checkOut || o.checkIn >= checkOut || checkIn >= o.checkOut) continue;
        const shared = daysBetween(checkIn > o.checkIn ? checkIn : o.checkIn, addDays(checkOut < o.checkOut ? checkOut : o.checkOut, -1));
        const both = sleepers(o, here).filter((p) => shared.some((n) => sleepsOn(p, n)));
        if (!both.length) continue;
        const some = both.length < trip.people.length ? both : [];
        const who = some.length ? ` for ${some.map((p) => p.name).join(", ")}` : "";
        const night = dayText(checkIn > o.checkIn ? checkIn : o.checkIn);
        out.push({ text: `${s.title} and ${o.title} are both booked${who} for the night of ${night}.`, title: `Two places booked on ${night}`, facts: [s.title, o.title], who: some.map((p) => p.id) });
      }
      if (trip.startsOn && trip.endsOn && (checkIn < trip.startsOn || checkOut > trip.endsOn)) out.push({ text: `${s.title} is booked for nights that aren't part of the trip.`, title: "Booked for nights that aren't part of the trip", facts: [s.title], who: [] });
    }
    const without = here.filter((p) => !s.rooms.some((r) => r.people.includes(p.id)));
    // No one in any room means rooms haven't been picked yet, which the app says elsewhere.
    if (without.length && without.length < here.length) out.push({ text: `No room yet at ${s.title}: ${without.map((p) => p.name).join(", ")}.`, title: "No room yet", facts: [s.title], who: without.map((p) => p.id) });
    for (const g of petGroups(petsWith(trip.pets, here))) {
      const is = allowedAt(s, g), names = petNames(g.pets);
      for (const { pet, over } of notUnder(s, g)) {
        const title = over ? `${pet.name} is over the weight limit at ${s.title}` : `We don't know if ${pet.name} is under the weight limit at ${s.title}`, why = limitText(s, pet);
        out.push({ text: `${title}. ${why}`, title, facts: [why], who: [] });
      }
      if (is === "yes") continue;
      const title = is ? `${names} can't stay at ${s.title}` : `We don't know if ${names} can stay at ${s.title}`, why = is ? allowedText(g, false) : NOT_ADDED;
      out.push({ text: `${title}. ${why.replace(/\.$/, "")}.`, title, facts: [why], who: [] });
    }
    return out.map((p) => ({ stayId: s.id, ...p }));
  });
  // Some have a bed and some don't, which "nothing booked" alone wouldn't show.
  for (const { people, nights } of leftOut(trip)) for (const { from, to } of runs(nights)) {
    const title = `Nowhere to sleep ${from === to ? "on " : ""}${rangeText(from, to)}`;
    out.push({ stayId: booked.find((s) => covers(s, from))!.id, text: `${title}: ${people.map((p) => p.name).join(", ")}.`, title, facts: [], who: people.map((p) => p.id) });
  }
  return out;
}

export const ANSWERS: Record<Answer, string> = { works: "Works for me", unsure: "Not sure", no: "Doesn't work" };

/** Whether what people want in a place to stay still matters. It doesn't on a trip with no nights, or once a place is booked for every one of them. */
export const choosingPlaces = (trip: Booked): boolean => !trip.startsOn || !trip.endsOn || openNights(trip).length > 0;

/** Whether nothing is waiting for someone: they've said what they want and can spend, if it still matters, looked at every house, and answered every open question and set of dates. */
export const isReady = (person: Guest & { wants: Wants | null }, stays: Stay[], openQuestions: number, dates: number, choosing: boolean, asOf: AsOf): boolean => !isAsked(person) || ((!choosing || !!person.wants?.spend) && !waitingFor(stays, person, false, asOf).length && !openQuestions && !dates);

// Splitting up. A split is only two things on the plan at the same time with different people in them.

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
type Timed = Pick<Item, "day" | "draftDay" | "kind" | "at" | "until" | "status"> & Partial<Pick<Item, "daysLater" | "lastDay" | "from" | "to">>;
/** "Los Angeles (LAX)" is the same place as "LAX" and "L.A. (LAX)". */
const placeKey = (words: string) => /\b[A-Z]{3}\b(?=\)?\s*$)/.exec(words.trim())?.[0] ?? cityOf(words).toLowerCase();
/** Whether one leaves that day from where the other has just arrived. */
const goesOn = (a: Timed, b: Timed): boolean =>
  isTravel(a.kind) && isTravel(b.kind) && !isSkipped(a) && !isSkipped(b) && a.day === b.day && a.draftDay === b.draftDay && !endsAfter(a) && !!a.until && !!b.at && b.at >= a.until && !!a.to && !!b.from && placeKey(a.to) === placeKey(b.from);
/** Over the date line, a flight lands at an earlier time than it left, on the same day. */
const turnsBack = (i: Timed): boolean => isTravel(i.kind) && !!i.at && !!i.until && i.until < i.at && !endsAfter(i);
/** Whether the second is the next flight after one over the date line. By the clock it can leave before the first one does. */
const connectsBack = (a: Timed, b: Timed): boolean => turnsBack(a) && goesOn(a, b);
/** Things on the plan in the order they happen: by day and time, and then what has no time. Seoul to Los Angeles at 10:30 AM lands at 5:40 AM that day, so the 7:15 AM
 *  flight from there comes after it. Whatever says what's first on a day goes by this, never by the clock alone. */
export function inOrder<I extends Timed>(items: I[]): I[] {
  const key = (i: I) => [i.day ?? "9999", String(i.draftDay ?? 0).padStart(4, "0"), i.at ?? "99"].join(" ");
  const out = [...items].sort((a, b) => key(a).localeCompare(key(b)));
  for (const first of out.filter(turnsBack)) {
    // What comes after the connection is after it too.
    for (let last = first; ; ) {
      const n = out.findIndex((i, k) => k < out.indexOf(last) && goesOn(last, i));
      if (n < 0) break;
      const [next] = out.splice(n, 1);
      out.splice(out.indexOf(last) + 1, 0, next!);
      last = next!;
    }
  }
  return out;
}
/** Whether two things overlap when the second is this many days after the first. One with no end is taken to last an hour, and one with no start is at no time. */
function overlap(a: Timed, b: Timed, days: number): boolean {
  if (isSkipped(a) || isSkipped(b) || !a.at || !b.at) return false;
  // A flight can land earlier on the clock than it left, so it's never taken to end before it started.
  const span = (i: Timed, at: string) => [minutes(at), isTaxi(i.kind) ? minutes(at) + 1 : i.lastDay ? 1440 : i.until ? Math.max(minutes(i.until) + endsAfter(i) * 1440, minutes(at) + 1) : minutes(at) + 60];
  const [[from, to], [start, end]] = [span(a, a.at), span(b, b.at)];
  return from < end + days * 1440 && start + days * 1440 < to;
}
/** Whether two things on one day of the plan are at the same time. A taxi that comes before dinner is over is how they leave it, so one never is. */
export const sameTime = (a: Timed, b: Timed): boolean => !isIdea(a) && !isTaxi(a.kind) && !isTaxi(b.kind) && a.day === b.day && a.draftDay === b.draftDay && !connectsBack(a, b) && !connectsBack(b, a) && overlap(a, b, 0);
/** Whether something is on its way during something else, which can be on the day after it leaves: one that lands at 8:40 is, at 8:30 that morning. */
function onItsWay(ride: Timed, i: Timed): boolean {
  const days = ride.day && i.day ? Math.round((asDate(i.day).getTime() - asDate(ride.day).getTime()) / 86_400_000) : ride.draftDay && i.draftDay ? i.draftDay - ride.draftDay : null;
  return days !== null && overlap(ride, i, days);
}
/** What else someone has said they're in for at the same time as something they're in for. What they travel on and what's on the ground
 *  aren't a double booking: someone who's in for a train and for lunch during it is having lunch on the train (`aboardDuring`). */
export const doubleBooked = <I extends Item>(items: I[], personId: string, i: I): I[] =>
  i.in.includes(personId) ? items.filter((o) => o.id !== i.id && o.in.includes(personId) && isTravel(o.kind) === isTravel(i.kind) && sameTime(i, o)) : [];
/** Whether someone is on the trip for something on the plan. What gets them there can leave on a day before their first. */
const thereFor = (p: Away, i: Timed): boolean => !i.day || thereOn(p, i.day) || (isTravel(i.kind) && !!p.arrives && i.day < p.arrives && addDays(i.day, endsAfter(i)) >= p.arrives);
/** Whether someone is doing something, going by what they've said. A taxi is only for whoever is in it, and so is a flight, a train, a bus or a boat once anybody has
 *  said they're in for it (the owner's choice, 1 January 2027, over keeping it on everyone's day): one person's flight home isn't what the others do that day. */
const doing = (items: Item[], person: Guest, i: Item): boolean =>
  i.in.includes(person.id) || (!isTaxi(i.kind) && thereFor(person, i) && (isSkipped(i) || (!(isTravel(i.kind) && i.in.length) && !i.out.includes(person.id) && !items.some((o) => o !== i && o.in.includes(person.id) && sameTime(i, o)))));
/** Why something is left off someone's day when it's only the date: it's before they get there or after they leave, and they haven't said either way. */
export const awayFor = (person: Guest, i: Item): "before" | "after" | null =>
  thereFor(person, i) || i.in.includes(person.id) || i.out.includes(person.id) ? null : hasLeft(person, i.day!) ? "after" : "before";
/** What someone is traveling on during something else that's theirs to do, as when a flight is late and picking up the car isn't moved. Being on a
 *  flight isn't choosing it over the car: it's only others' to do if somebody who's there is free. A flight nobody has said they're in for is everyone's.
 *  Someone who's in for a train and for lunch during it is having lunch on the train. */
export function aboardDuring<I extends Item>(items: I[], person: Guest, people: Guest[], i: I): I | undefined {
  if (isTravel(i.kind) || isSkipped(i) || i.out.includes(person.id) || (!thereFor(person, i) && !i.in.includes(person.id))) return;
  const during = items.filter((o) => isTravel(o.kind) && onItsWay(o, i));
  if (!during.length) return;
  const on = (p: Guest) => during.find((o) => (o.kind === "flight" ? o.in.includes(p.id) || (!o.in.length && !o.out.includes(p.id)) : o.in.includes(p.id) && !i.in.includes(p.id)));
  if (!i.in.includes(person.id) && (i.in.length || people.some((p) => thereFor(p, i) && !i.out.includes(p.id) && !on(p)))) return;
  return on(person);
}
/** For a planner: what's on the plan while whoever would do it is on a flight, a train, a bus or a boat. */
export function planProblems(trip: { items: Item[]; people: Guest[] }): (Problem & { itemId: string; day: string | null })[] {
  return trip.items.flatMap((i) => {
    const during = trip.people.map((p) => aboardDuring(trip.items, p, trip.people, i)).find((o) => o);
    return during ? [{ itemId: i.id, day: i.day, text: `${i.title} is at the same time as ${during.title}.`, title: "Two things at the same time", facts: [i.title, during.title], who: [] }] : [];
  });
}
/** The plan as it is for one person: what they're doing, and what's left to others. Something they said isn't for them is
 *  others', and so is something they haven't answered that's at the same time as something they're in for, or on a day
 *  they aren't there. Saying they're in makes it theirs on any day. A skipped one is nobody's to pick, so it stays where everyone sees that it's off. Something with nobody
 *  left to do it stays on everyone's day too (`aboardDuring`). */
export function yourDay<I extends Item>(items: I[], person: Guest, people: Guest[]): { mine: I[]; others: I[] } {
  const isMine = (i: I) => doing(items, person, i) || !!aboardDuring(items, person, people, i);
  return { mine: items.filter(isMine), others: items.filter((i) => !isMine(i)) };
}
/** The flights, trains, buses and boats someone is on: what they've said they're in for, and what nobody has and they haven't turned down. What gets them
 *  there can leave before they count as there, and what leaves after they've gone home isn't theirs. */
export const theirTravel = <I extends Item>(items: I[], person: Guest): I[] =>
  items.filter((i) => doing(items, person, i) && isTravel(i.kind) && !isSkipped(i) && !!i.day);
/** Whether this is what someone leaves home for: they haven't traveled yet, or slept anywhere on the trip. */
export const leavesHome = (trip: { startsOn: string | null; stays: Booking[]; items: Item[] }, person: Guest, i: Item): boolean =>
  !!trip.startsOn && !!i.day && isTravel(i.kind) && inOrder(theirTravel(trip.items, person))[0]?.id === i.id && !daysBetween(addDays(trip.startsOn, -1), addDays(i.day, -1)).some((n) => stayOn(trip.stays, n, person));
/** Who still has to say which way they're going where there's a choice: things at the same time, none of which they're in for,
 *  and at least one of which they haven't turned down. A flight and what's on the ground aren't a choice (`aboardDuring`), and a child isn't asked. */
export function notPicked<P extends Guest>(items: Item[], people: P[]): P[] {
  const apart = (a: Item, b: Item) => a.kind === "flight" && !isTravel(b.kind);
  const choices = items.map((i) => items.filter((o) => o === i || (sameTime(i, o) && !apart(i, o) && !apart(o, i)))).filter((c) => c.length > 1);
  return people.filter((p) => isAsked(p) && choices.some((all) => { const c = all.filter((i) => thereFor(p, i)); return c.length > 1 && !c.some((i) => i.in.includes(p.id)) && !c.every((i) => i.out.includes(p.id)); }));
}

/** Not on a day, neither a date nor one of the draft's. */
export const isIdea = (i: Pick<Item, "day" | "draftDay">): boolean => !i.day && !i.draftDay;
/** Skipped: still shown on its day, and left out of everything that's counted or asked for. */
export const isSkipped = (i: Pick<Item, "status">): boolean => i.status === "skipped";
/** It has to be booked and isn't. A skipped one keeps what was said, for if it's back on. */
export const needsBooking = (i: Pick<Item, "book" | "status">): boolean => i.book && !isSkipped(i);
/** Whether a day has anything on it that's still happening. */
export const hasPlan = (items: Pick<Item, "day" | "status">[], day: string): boolean => items.some((i) => i.day === day && !isSkipped(i));

/** What's on a day that wouldn't be part of the trip on these dates: these go back to the ideas. */
export const outsideDays = <I extends Pick<Item, "day" | "draftDay">>(items: I[], from: string, to: string): I[] => {
  const days = daysBetween(from, to).length;
  return items.filter((i) => (i.day ? i.day < from || i.day > to : !!i.draftDay && i.draftDay > days));
};

/** The flights, trains, buses and boats that arrive on this day after leaving on an earlier one, as they are for one person: what they're on, not what's
 *  left to others. Someone arriving that day wasn't on the trip when it left, so that doesn't count against it. */
export function landingsOn<I extends Item>(items: I[], person: Guest, on: { day: string } | { draftDay: number }): I[] {
  const anytime = { ...person, arrives: null, leaves: null };
  return items.filter((i) => {
    const after = isTravel(i.kind) && !isSkipped(i) ? endsAfter(i) : 0;
    if (!after) return false;
    const lands = "day" in on ? !!i.day && addDays(i.day, after) === on.day : !!i.draftDay && i.draftDay + after === on.draftDay;
    return lands && doing(items.filter((o) => o.day === i.day && o.draftDay === i.draftDay), anytime, i);
  });
}

/** What began on an earlier day and is still going on this one, as it is for one person: what they're on, and here for or said they're in for. */
export function continuingOn<I extends Item>(items: I[], person: Guest, day: string): I[] {
  const anytime = { ...person, arrives: null, leaves: null };
  return items.filter((i) => !!i.day && !!i.lastDay && i.day < day && day <= i.lastDay && !isSkipped(i) && (thereOn(person, day) || i.in.includes(person.id))
    && doing(items.filter((o) => o.day === i.day), anytime, i));
}
/** Where one of its days falls, for a thing that runs several, with the time it ends. "" for anything else. */
export function spanText(i: Pick<Item, "day" | "lastDay" | "until">, day: string): string {
  if (!i.day || !i.lastDay) return "";
  if (day <= i.day) return `Until ${weekdayText(i.lastDay)}${i.until ? ` at ${timeText(i.until)}` : ""}`;
  return day >= i.lastDay ? (i.until ? `Last day, until ${timeText(i.until)}` : "Last day") : `Day ${daysBetween(i.day, day).length} of ${daysBetween(i.day, i.lastDay).length}`;
}
