// What a change is called on Home and on the What changed page, and the text a planner sends to the group about them.
import { usedCurrencies, shares } from "./costs.ts";
import { addDays, dayKey, dayText, daysBetween, rangeText, timeText, weekdayName, weekdayText } from "./dates.ts";
import { arrivesWord, isTaxi, isTravel } from "./flights.ts";
import { amount } from "./off.ts";
import { names } from "./names.ts";
import { money } from "./parts.ts";
import { petCount } from "./pets.ts";
import { jobWhen } from "./jobs.ts";
import { thereOn, yourDay } from "./rules.ts";
import type { TripView } from "./types.ts";
import { seatsLeft } from "./travel.ts";
import { asGuests, asItem, type CarWas, type Change, type ChangeTrip as Trip, type CostWas, dayMoved, fold, type ItemWas, type JobWas, movedPlace, type PetWas, type PurseWas, type RideWas, type StayWas, statesOf, stillSo, type TicketWas, type Told, type What } from "./changes.ts";

type One<W extends What> = Extract<Change, { what: W }>;

/** What a change is called: a line for what's so now, what it was before, and what whoever did it did ("changed it"). */
export interface Words { title: string; lines: string[]; did: string }

const nameOf = (trip: Trip, id: string | null) => (trip.people.find((p) => p.id === id) ?? trip.off?.find((p) => p.id === id))?.name;
const onDays = (s: ItemWas) => (s.lastDay ? rangeText(s.day, s.lastDay) : weekdayText(s.day));
const whenOf = (s: ItemWas) => `${onDays(s)}${s.at ? ` at ${timeText(s.at)}` : ""}`;
const stayDays = (s: StayWas) => (s.checkIn && s.checkOut ? rangeText(s.checkIn, s.checkOut) : "");

function itemWords(c: One<"item">, trip: Trip): Words {
  const { before: b, after: a } = c;
  const now = trip.items.find((i) => i.id === c.id);
  const title = now?.title ?? (a ?? b)!.title;
  if (!a) return { title: `${title} is off the plan`, lines: [`It was on ${whenOf(b!)}`, ...(now && !now.day && !now.draftDay ? ["It's an idea again"] : [])], did: "took it off" };
  if (!b) return { title: `New on the plan: ${title}`, lines: [whenOf(a)], did: "added it" };
  if (a.skipped) return { title: `${title} is skipped`, lines: [`It was on ${whenOf(b)}`], did: "skipped it" };
  const ride = isTaxi(a.kind) ? taxiWords(a, b, title, trip) : null;
  if (ride) return ride;
  if (b.skipped) return { title: `${title} is back on`, lines: [whenOf(a)], did: "put it back on" };
  const place = movedPlace(a.place, b.place) ? [`Now: ${a.place}`, `Before: ${b.place}`] : [];
  if (dayMoved(a, b)) return { title: `${title} is on ${a.at !== b.at ? whenOf(a) : onDays(a)}`, lines: [`It was on ${a.at !== b.at ? whenOf(b) : onDays(b)}`, ...place], did: "moved it" };
  if (a.at !== b.at) return { title: a.at ? `${title} ${isTravel(a.kind) ? "leaves" : isTaxi(a.kind) ? "comes" : "is"} at ${timeText(a.at)}` : `${title} has no time now`, lines: [b.at ? `It was at ${timeText(b.at)}` : "It had no time before", ...place], did: "changed it" };
  if (a.until && b.until && a.until !== b.until) return { title: `${title} ${isTravel(a.kind) ? `${arrivesWord(a.kind).toLowerCase()}s` : "ends"} at ${timeText(a.until)}`, lines: [`It was ${timeText(b.until)}`, ...place], did: "changed it" };
  return { title: `${title} is somewhere else now`, lines: place, did: "changed it" };
}

/** Another one instead, or somebody in or out of it. When it comes is said the way it is for anything else on the plan. */
function taxiWords(a: ItemWas, b: ItemWas, title: string, trip: Trip): Words | null {
  if (a.title !== b.title) return { title, lines: [whenOf(a), `Before: ${b.title}`], did: "changed it" };
  if (dayMoved(a, b) || a.at !== b.at) return null;
  const [on, off] = [a.in.filter((p) => !b.in.includes(p)), b.in.filter((p) => !a.in.includes(p))];
  if (!on.length && !off.length) return null;
  const it = /^The\b/.test(title) ? title.replace("The", "the") : `the ${title}`;
  const mine = on.includes(trip.me) ? `You're in ${it}` : off.includes(trip.me) ? `You aren't in ${it} anymore` : "", all = a.in.map((p) => nameOf(trip, p)).filter((n) => !!n) as string[];
  return { title: mine || `${title} has other people in it`, lines: [whenOf(a), ...(on.includes(trip.me) && all.length === 1 ? [] : [`In it now: ${names(all)}`])], did: "changed it" };
}

function stayWords(c: One<"stay">, trip: Trip): Words {
  const { before: b, after: a } = c;
  const title = trip.stays.find((s) => s.id === c.id)?.title ?? (a ?? b)!.title;
  if (!a?.booked) return { title: `${title} isn't booked anymore`, lines: [], did: a ? "changed it" : "took it off" };
  if (!b?.booked) return { title: `${title} is booked`, lines: [], did: b ? "booked it" : "added it" };
  return { title: stayDays(a) ? `${title} is booked for ${stayDays(a)}` : `${title} is booked, with no days`, lines: [stayDays(b) ? `It was ${stayDays(b)}` : "It had no days before"], did: "changed it" };
}

function roomWords(c: One<"room">, trip: Trip): Words | null {
  const { before: b, after: a } = c, mine = c.who === trip.me, name = nameOf(trip, c.who);
  if (!name) return null;
  const whose = mine ? "Your room" : `${name}'s room`;
  // Which place it's at only needs saying when they're booked at more than one.
  const at = trip.stays.filter((s) => s.booked).length > 1 ? trip.stays.filter((s) => s.id === c.id).map((s) => s.title) : [];
  if (!a) return { title: mine ? "You don't have a room now" : `${name} doesn't have a room now`, lines: [...at, `Before: ${b!.name}`], did: "changed it" };
  return { title: b ? `${whose} changed` : `${whose} is picked`, lines: [...at, ...(b ? [`Now: ${a.name}`, `Before: ${b.name}`] : [a.name])], did: b ? "changed it" : "picked it" };
}

function carWords(c: One<"car">, trip: Trip, today: string): Words {
  const { before: b, after: a } = c;
  const driver = (s: CarWas) => (s.driver === trip.me ? "You" : (nameOf(trip, s.driver) ?? "Someone"));
  const is = (s: CarWas) => (s.driver === trip.me ? "are" : "is");
  const car = trip.cars.find((x) => x.id === c.id), title = car?.title ?? (a ?? b)!.title;
  if (!a) return { title: `Car removed: ${title}`, lines: b!.driver ? [`${driver(b!)} ${b!.driver === trip.me ? "were" : "was"} driving`] : [], did: "took it off" };
  const left = car && seatsLeft(car, trip.people, today), seats = left == null ? [] : [left === 1 ? "1 seat is free" : left ? `${left} seats are free` : "It's full"];
  if (!b) return a.driver ? { title: `${driver(a)} ${is(a)} driving`, lines: seats, did: "added it" } : { title: `New car: ${title}`, lines: ["No driver yet"], did: "added it" };
  const was = b.driver ? [`${driver(b)} ${b.driver === trip.me ? "were" : "was"} driving`] : [];
  return a.driver ? { title: `${driver(a)} ${is(a)} driving`, lines: [title, ...was], did: "changed it" } : { title: `No driver for ${title}`, lines: was, did: "changed it" };
}

function rideWords(c: One<"ride">, trip: Trip): Words | null {
  const { before: b, after: a } = c, mine = c.who === trip.me, name = nameOf(trip, c.who);
  if (!name) return null;
  const withWhom = (s: RideWas) => (s.driver === trip.me ? "With you" : s.driver ? `With ${nameOf(trip, s.driver) ?? "someone"}` : s.title);
  // Someone in or out of your own car, which is what a driver needs to know.
  if (!mine && a?.driver === trip.me) return { title: `${name} is riding with you`, lines: [], did: "added it" };
  if (!mine && b?.driver === trip.me) return { title: `${name} isn't riding with you anymore`, lines: [], did: "changed it" };
  const whose = mine ? "Your ride" : `${name}'s ride`;
  if (!a) return { title: mine ? "You don't have a ride now" : `${name} doesn't have a ride now`, lines: [`Before: ${withWhom(b!)}`], did: "changed it" };
  return { title: b ? `${whose} changed` : `${whose} is picked`, lines: b ? [`Now: ${withWhom(a)}`, `Before: ${withWhom(b)}`] : [withWhom(a)], did: b ? "changed it" : "picked it" };
}

function costWords(c: One<"cost">, trip: Trip): Words {
  const { before: b, after: a } = c, s = (a ?? b)!;
  // Which dollars only needs saying when there's more than one currency about.
  const many = new Set([...usedCurrencies(trip), a?.currency, b?.currency].filter(Boolean)).size > 1;
  const sum = (cents: number, x: CostWas) => (many ? money : amount)(cents, x.currency);
  const you = (id: string, start: boolean) => (id === trip.me ? (start ? "You" : "you") : (nameOf(trip, id) ?? (start ? "Someone" : "someone")));
  const part = (x: CostWas) => (x.split.includes(trip.me) ? Math.abs(shares(x).get(trip.me)!) : null);
  const paid = (x: CostWas) => (x.cents < 0 ? `${you(x.paidBy, true)} got ${sum(-x.cents, x)} back` : `${you(x.paidBy, true)} paid ${sum(x.cents, x)}`);
  if (s.payback) {
    const line = `${you(s.paidBy, true)} paid ${you(s.split[0], false)} back`;
    if (!b) return { title: line, lines: [sum(s.cents, s)], did: "added it" };
    if (!a) return { title: `Removed: ${line}`, lines: [sum(s.cents, s)], did: "took it off" };
    return { title: line, lines: [`Now: ${sum(a.cents, a)}`, `Before: ${sum(b.cents, b)}`], did: "changed it" };
  }
  const title = trip.costs.find((x) => x.id === c.id)?.title ?? s.title;
  if (!b) return { title: a!.cents < 0 ? `Money back: ${title}` : `New cost: ${title}`, lines: [...(a!.paidBy === trip.me || part(a!) == null ? [paid(a!)] : []), ...(part(a!) != null ? [`Your part is ${sum(part(a!)!, a!)}`] : [])], did: "added it" };
  if (!a) return { title: `Cost removed: ${title}`, lines: [part(b) != null ? `Your part was ${sum(part(b)!, b)}` : `It was ${sum(Math.abs(b.cents), b)}`], did: "took it off" };
  const [now, was] = [part(a), part(b)];
  const lines = now !== was || (now != null && a.currency !== b.currency) ? [now == null ? "You don't have a part in it now" : `Your part is ${sum(now, a)}`, was == null ? "You had no part in it before" : `It was ${sum(was, b)}`]
    : a.cents !== b.cents || a.currency !== b.currency ? [`Now: ${sum(Math.abs(a.cents), a)}`, `Before: ${sum(Math.abs(b.cents), b)}`]
    : a.paidBy !== b.paidBy ? [paid(a), `Before, it said ${you(b.paidBy, false)}`] : ["It's split another way"];
  return { title: `${title} changed`, lines, did: "changed it" };
}

function datesWords(c: One<"dates">): Words {
  const { before: b, after: a } = c;
  const ideas = a?.ideas ? [`${a.ideas} ${a.ideas === 1 ? "thing" : "things"} on the plan went back to the ideas`] : [];
  return { title: `The trip is ${rangeText(a!.from, a!.to)}`, lines: [...(b ? [`It was ${rangeText(b.from, b.to)}`] : []), ...ideas], did: b ? "changed the dates" : "picked the dates" };
}

function personWords(c: One<"person">, trip: Trip): Words {
  const mine = c.id === trip.me, name = nameOf(trip, c.id) ?? (c.before ?? c.after)!.name;
  if (!c.after?.coming) return { title: `${name} isn't coming anymore`, lines: [], did: `took ${name} off` };
  return { title: mine ? "You're coming after all" : `${name} is coming after all`, lines: [], did: `put ${mine ? "you" : name} back` };
}

/** Only ever told to whoever's number it is, when a planner put it in. Theirs isn't news to anyone else. */
function phoneWords(c: One<"phone">, trip: Trip): Words | null {
  if (c.who !== trip.me) return null;
  const by = nameOf(trip, c.by) ?? "Someone";
  if (!c.after) return { title: `${by} took your phone number off`, lines: [], did: "took it off" };
  return { title: `${by} ${c.before ? "changed" : "added"} your phone number`, lines: ["Everyone on the trip can see it"], did: c.before ? "changed it" : "added it" };
}

function ticketWords(c: One<"ticket">, trip: Trip): Words {
  const { before: b, after: a } = c, s = (a ?? b)!;
  const now = trip.tickets?.find((t) => t.id === c.id);
  const title = now?.title ?? s.title, on = trip.items.find((i) => i.id === s.item)?.title ?? trip.stays.find((x) => x.id === s.stay)?.title ?? s.on;
  const whose = (t: TicketWas) => (!t.personId ? "everyone" : t.personId === trip.me ? "you" : (nameOf(trip, t.personId) ?? "someone"));
  const mine = a?.personId === trip.me && !!a.item;
  if (!a) return { title: `Removed from ${on}: ${title}`, lines: [`It was for ${whose(b!)}`], did: "took it off" };
  if (!b) return { title: mine ? `Your ticket for ${on} is here` : `New on ${on}: ${title}`, lines: [mine ? title : `For ${whose(a)}`], did: "added it" };
  return { title: `${title} is for ${whose(a)} now`, lines: [on, `Before: ${whose(b)}`], did: "changed it" };
}

function purseWords(c: One<"purse">, trip: Trip): Words {
  const said = (s: PurseWas) => {
    const all = [...s.people].sort((a, b) => Number(b === trip.me) - Number(a === trip.me)).map((id) => (id === trip.me ? "You" : (nameOf(trip, id) ?? "Someone")));
    return names(all);
  };
  const { before: b, after: a } = c;
  if (!a) return { title: `${said(b!)} don't share money anymore`, lines: [], did: "said so" };
  return { title: `${said(a)} share money now`, lines: b ? [`Before: ${said(b)}`] : [`What ${a.people.includes(trip.me) ? "you" : "they"} owe is added together`], did: "said so" };
}

function petWords(c: One<"pet">, trip: Trip): Words {
  const { before: b, after: a } = c, s = (a ?? b)!, name = trip.pets?.find((p) => p.id === c.id)?.name ?? s.name;
  if (!a) return { title: `${name} isn't coming anymore`, lines: [petLine(b!)], did: `took ${name} off` };
  const with_ = names([...s.people].sort((x, y) => Number(y === trip.me) - Number(x === trip.me)).map((id) => (id === trip.me ? "you" : (nameOf(trip, id) ?? "someone"))));
  return { title: `${name} is coming`, lines: [petLine(a), `With ${with_}`], did: `added ${name}` };
}
const petLine = ({ kind }: PetWas) => { const what = petCount([{ kind }]); return what[0].toUpperCase() + what.slice(1); };

function jobWords(c: One<"job">, trip: Trip): Words | null {
  const { before: b, after: a } = c, me = trip.me;
  const job = trip.jobs?.find((j) => j.id === c.id), title = job?.title ?? (a ?? b)!.title;
  const doing = (s: JobWas) => (s.who === me ? "You're doing it" : s.who ? `${nameOf(trip, s.who) ?? "Someone"} is doing it` : "Nobody is doing it yet");
  const when = (s: JobWas) => jobWhen(trip, s) || "No day is set";
  if (!a) return { title: `Job removed: ${title}`, lines: b!.who ? [b!.who === me ? "It was yours" : `${nameOf(trip, b!.who) ?? "Someone"} was doing it`] : [], did: "took it off" };
  if (a.done !== !!b?.done) return a.done ? { title: `Done: ${title}`, lines: c.by !== a.who && a.who && a.who !== me ? [doing(a).replace("is doing it", "was doing it")] : [], did: c.by === a.who ? "did it" : "checked it off" } : { title: `Not done after all: ${title}`, lines: [doing(a)], did: "changed it" };
  if (a.who === me && b?.who !== me) return { title: `Your job: ${title}`, lines: a.day ? [when(a)] : [], did: c.by === me ? "took it" : "gave it to you" };
  if (!b) return { title: `New job: ${title}`, lines: [...(a.day ? [when(a)] : []), doing(a)], did: !job || job.addedBy === c.by ? "added it" : c.by === a.who ? "took it" : "changed it" };
  if (a.who !== b.who) return { title: b.who === me ? `Not your job anymore: ${title}` : a.who ? `${nameOf(trip, a.who) ?? "Someone"} is doing this: ${title}` : `Nobody is doing this: ${title}`, lines: b.who === me ? (a.who ? [doing(a)] : []) : b.who ? [`${nameOf(trip, b.who) ?? "Someone"} was`] : [], did: !a.who && c.by === b.who ? "gave it back" : c.by === a.who ? "took it" : "changed it" };
  return { title, lines: [`Now: ${when(a)}`, `Before: ${when(b)}`], did: "changed it" };
}

function bookingWords(c: One<"booking">, trip: Trip): Words | null {
  const { before: b, after: a } = c, me = trip.me;
  if (!a) return null;
  const title = trip.items.find((i) => i.id === c.id)?.title ?? a.title, was = b?.who ? [b.who === me ? "You were" : `${nameOf(trip, b.who) ?? "Someone"} was`] : [];
  // A planner can also say that it never needed booking.
  if (!a.needed) return c.by === b?.who ? { title: `${title} is booked`, lines: [], did: "booked it" } : { title: `${title} doesn't need booking anymore`, lines: was, did: "changed it" };
  if (a.who === me) return { title: `You're booking ${title}`, lines: [], did: "put you down for it" };
  if (b?.who === me) return { title: `You aren't booking ${title} anymore`, lines: a.who ? [`${nameOf(trip, a.who) ?? "Someone"} is`] : [], did: "changed it" };
  if (a.who) return { title: `${nameOf(trip, a.who) ?? "Someone"} is booking ${title}`, lines: was, did: c.by === a.who ? "said so" : "changed it" };
  return { title: `Nobody is booking ${title}`, lines: was, did: c.by === b?.who ? "gave it back" : "changed it" };
}

/** What to call a change, or null for one about somebody who's been deleted. `today` is for who's still in a car. */
export function wordsOf(c: Change, trip: Trip, today: string): Words | null {
  switch (c.what) {
    case "item": return itemWords(c, trip);
    case "stay": return stayWords(c, trip);
    case "phone": return phoneWords(c, trip);
    case "ticket": return ticketWords(c, trip);
    case "job": return jobWords(c, trip);
    case "booking": return bookingWords(c, trip);
    case "room": return roomWords(c, trip);
    case "car": return carWords(c, trip, today);
    case "ride": return rideWords(c, trip);
    case "cost": return costWords(c, trip);
    case "purse": return purseWords(c, trip);
    case "dates": return datesWords(c);
    case "person": return personWords(c, trip);
    case "pet": return petWords(c, trip);
  }
}

/** The day something was done, where this device is. */
export const dayOf = (at: string): string => dayKey(new Date(at));
/** "today", "yesterday", "on Monday" within the week, and "on December 20" before that. */
export function agoText(at: string, today: string): string {
  const day = dayOf(at);
  return day >= today ? "today" : day === addDays(today, -1) ? "yesterday" : daysBetween(day, today).length <= 7 ? `on ${weekdayName(day)}` : `on ${dayText(day)}`;
}
/** A day as a heading: "Today", "Yesterday", or "Monday, December 28". */
export const dayHeading = (day: string, today: string): string => (day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : weekdayText(day));
/** "Pete moved it", "You changed it". */
export const byLine = (c: Pick<Change, "by">, did: string, trip: Pick<Trip, "me" | "people" | "off">): string => `${c.by === trip.me ? "You" : ((trip.people.find((p) => p.id === c.by) ?? trip.off?.find((p) => p.id === c.by))?.name ?? "Someone")} ${did}`;

/** The time or day something on the plan had when they last looked, for its row on the day itself while the trip is on. "" when neither has changed. */
export function wasText(changes: Change[] | undefined, item: string): string {
  const c = changes?.find((x) => x.what === "item" && x.id === item) as One<"item"> | undefined;
  if (!c?.before || !c.after || c.after.skipped || c.before.skipped) return "";
  if (c.before.day !== c.after.day) return `Was on ${weekdayText(c.before.day)}`;
  return c.before.at && c.before.at !== c.after.at ? `Was at ${timeText(c.before.at)}` : "";
}

// ---- The text to the group ----

const MOST_LINES = 12;
/** How far back the first text goes, when nobody has sent one yet. */
const FIRST_TEXT_DAYS = 7;
/** Whether something on the plan is for the group. One that most of the people there that day aren't doing is only for those who are. */
function forEveryone(c: One<"item">, trip: Trip): boolean {
  const s = (c.after ?? c.before)!, now = trip.items.find((i) => i.id === c.id);
  const item = now?.day ? now : asItem(c.id, s), all = [...trip.items.filter((i) => i.id !== c.id), item];
  const there = trip.people.filter((p) => thereOn(p, s.day));
  return there.filter((p) => yourDay(all, p, trip.people).mine.includes(item)).length * 2 > there.length;
}
const sentences = (parts: string[]) => parts.map((s) => (/[.!?]$/.test(s) ? s : `${s}.`)).join(" ");
function groupLine(c: Change, trip: Trip, today: string): string | null {
  if (c.what === "item") {
    if (!forEveryone(c, trip)) return null;
    const { title, lines } = itemWords(c, trip), { before: b, after: a } = c;
    if (!b) return sentences([`${title}, on ${lines[0]}`]);
    // The day is the page's heading in the app. Here it has to be said.
    const time = a && !a.skipped && !b.skipped && !dayMoved(a, b) && a.at && (a.at !== b.at || (b.until && a.until !== b.until));
    if (time) return sentences([`${title} on ${onDays(a)}`, ...lines]);
    return sentences([title, ...lines]);
  }
  // What's only for some people (a room, a ride, a cost) is on their own list. Who isn't coming is left to a planner to say, because they can be in the group text.
  if (c.what !== "stay" && c.what !== "dates") return null;
  const w = wordsOf(c, trip, today)!;
  return sentences([w.title, ...w.lines]);
}
/** What a group text says has changed: everything for everyone since the last one was sent, or this last week. `rows` are oldest first, as a planner gets them. */
export function groupLines(trip: Trip & Pick<TripView, "startsOn" | "endsOn">, rows: Change[], told: Told | null, today: string): string[] {
  const from = addDays(today, -FIRST_TEXT_DAYS), hidden = new Set(trip.stays.filter((s) => !s.shown).map((s) => s.id));
  const since = asGuests(rows, hidden, null).filter((c) => (told ? c.at > told.upTo : dayOf(c.at) >= from));
  return stillSo(fold(since), statesOf(trip)).map((c) => groupLine(c, trip, today)).filter((l) => l != null);
}
/** The text a planner sends to the group (the owner's choice, 30 December 2026, over the app emailing everyone), to change or send as it is. */
export function groupText(lines: string[], link?: string): string {
  const more = lines.length - MOST_LINES;
  const said = more > 1 ? [...lines.slice(0, MOST_LINES), `${more} more things changed.`] : lines;
  return ["Hi everyone! Here's what changed on our trip.", ...said, ...(link ? [`It's all here: ${link}`] : [])].join("\n\n");
}
