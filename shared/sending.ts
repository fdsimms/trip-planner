// What somebody can send from their own phone to anyone at all: a day, tonight's address, who owes whom, or one thing on the plan (the owner's choices, 1 January
// 2027: from a button on the thing itself, over one page under More for all of them). A text can be passed on, so a confirmation number, a note and where somebody
// sets out from are never in one, and how to get in only once they say so (`howToGetIn`; the same day, over having it in from the start with a warning).
import { settleUp } from "./costs.ts";
import { addDays, timeText, weekdayText } from "./dates.ts";
import { arrivalRows } from "./facts.ts";
import { arrivesWord, endsAfter, isTaxi, isTravel, routeLines } from "./flights.ts";
import { jobsOn } from "./jobs.ts";
import { goneBefore, leavesOn, withoutHome } from "./leaving.ts";
import { mapOf } from "./maps.ts";
import { names } from "./names.ts";
import { money } from "./parts.ts";
import { pursesOf, sharing } from "./purse.ts";
import { bedOn, continuingOn, isSkipped, landingsOn, sleepsOn, spanText, theirTravel, thereOn, wokeIn } from "./rules.ts";
import { ownWay } from "./travel.ts";
import { type Item, type Person, type Stay, STATUS_NAMES, type TripView, WAYS } from "./types.ts";

// What a day's text and tomorrow's (`groupMessage`, tomorrow.ts) both say.

/** Whoever is there on a day, or on the way. */
export const peopleOn = (trip: Pick<TripView, "people" | "items">, day: string): Person[] => trip.people.filter((p) => thereOn(p, day) || theirTravel(trip.items, p).some((i) => i.day === day));
const who = (some: Person[]): string => names(some.map((p) => p.name));
/** ", for Kit", when it isn't for all of them. */
const forWhom = (some: Person[], people: Person[]): string => (some.length && some.length < people.length ? `, for ${who(some)}` : "");
/** "9:00 AM: Boat tour, for Kit (optional)" */
export const planLine = (i: Item, people: Person[]): string =>
  `${i.at ? `${timeText(i.at)}: ` : ""}${i.title}${forWhom(people.filter((p) => i.in.includes(p.id)), people)}${i.status === "firm" ? "" : ` (${STATUS_NAMES[i.status].toLowerCase()})`}`;
/** Where somebody wakes up on a day, and where they go to bed. */
export const beds = (trip: Pick<TripView, "stays" | "items">, p: Person, day: string) => ({ from: wokeIn(trip, p, day), to: bedOn(trip, p, day) });
/** Who checks out of where on a day. Whoever has to leave before then isn't told the later time. A place that only planners can see is never in a text. */
export function checkOuts(trip: TripView, people: Person[], day: string): { stay: Stay; some: Person[] }[] {
  const gone = (p: Person, s: Stay) => leavesOn(trip.leaves, p.id, addDays(day, -1)).some((l) => l.stayId === s.id && l.day < day) || !!goneBefore(leavesOn(trip.leaves, p.id, day).filter((l) => l.stayId === s.id), s.checkOutBy);
  return trip.stays.filter((s) => s.shown && s.booked).flatMap((s) => { const some = people.filter((p) => { const { from, to } = beds(trip, p, day); return from?.id === s.id && to?.id !== s.id && !!from.checkOutBy && !gone(p, s); }); return some.length ? [{ stay: s, some }] : []; });
}
/** "Who's doing what:", and each job that isn't done. */
export function jobLines(trip: TripView, people: Person[], day: string): string[] {
  const jobs = people.flatMap((p) => jobsOn(trip, p.id, day).filter((j) => !j.done).map((j) => `${p.name}: ${j.title}${j.at ? ` at ${timeText(j.at)}` : ""}.`));
  return jobs.length ? ["Who's doing what:", ...jobs] : [];
}

/** When it gets there, with the day when that's a later one: "Lands: Saturday, June 12 at 9:30 AM". */
function landsLine(i: Item): string {
  const after = endsAfter(i), day = after && i.day ? weekdayText(addDays(i.day, after)) : "";
  return i.until || day ? `${arrivesWord(i.kind)}s: ${[day, i.until && timeText(i.until)].filter(Boolean).join(" at ")}` : "";
}

/** One day of the trip, to send. "" when it's over, or there's nothing to say about it. */
export function dayMessage(view: TripView, day: string, today: string): string {
  if (day < today) return "";
  const trip = withoutHome(view), people = peopleOn(trip, day);
  const blocks: { at: string; lines: string[] }[] = [], add = (at: string | null | undefined, ...lines: string[]) => blocks.push({ at: at ?? "99", lines: lines.filter(Boolean) });
  const on = (list: (p: Person) => Item[]) => trip.items.flatMap((i) => { const some = people.filter((p) => list(p).some((x) => x.id === i.id)); return some.length ? [{ i, some }] : []; });
  for (const { i } of on((p) => continuingOn(trip.items, p, day))) add("00", planLine({ ...i, at: null }, people), spanText(i, day));
  for (const { i, some } of on((p) => landingsOn(trip.items, p, { day }))) add(i.until, `${i.until ? `${timeText(i.until)}: ` : ""}${arrivesWord(i.kind)}${i.to ? ` in ${i.to}` : ""}${forWhom(some, people)}`, i.title);
  // In the order of the plan, where a flight over the date line can come before one that leaves earlier by the clock. So nothing on it is sorted by its own time.
  let last = "00";
  for (const i of trip.items) {
    if (i.day !== day || isSkipped(i) || (isTaxi(i.kind) && !i.in.length)) continue;
    last = i.at && i.at > last ? i.at : i.at ? last : "98";
    // Where a ride picks them up can be somebody's home.
    add(last, planLine(i, people), ...(isTravel(i.kind) ? [...routeLines(i), landsLine(i)] : isTaxi(i.kind) ? [] : [i.place, spanText(i, day)]));
  }
  for (const way of WAYS) {
    const said = people.flatMap((p) => { const w = ownWay(trip, p, way, day); return w ? [{ p, w, key: `${w.at ?? ""} ${w.how}` }] : []; });
    for (const key of new Set(said.map((x) => x.key))) {
      const some = said.filter((x) => x.key === key), { w } = some[0]!, all = some.length === people.length && people.length > 1, one = all || some.length === 1;
      add(w.at ?? (way === "there" ? "00" : null), `${w.at ? `${timeText(w.at)}: ` : ""}${all ? "Everyone" : who(some.map((x) => x.p))} ${way === "there" ? `get${one ? "s" : ""} there` : `leave${one ? "s" : ""} for home`}`, w.how === "Another way" ? "" : w.how);
    }
  }
  for (const { stay: s, some } of checkOuts(trip, people, day)) add(s.checkOutBy, `By ${timeText(s.checkOutBy)}: Check out of ${s.title}${forWhom(some, people)}`);
  const asleep = people.filter((p) => sleepsOn(p, day)), nights = trip.stays.filter((s) => s.shown && s.booked).flatMap((s) => {
    const some = asleep.filter((p) => beds(trip, p, day).to?.id === s.id), moving = some.some((p) => beds(trip, p, day).from?.id !== s.id);
    return some.length ? [[`${day === today ? "Tonight" : "That night"}${forWhom(some, asleep)}: ${s.title}`, s.address, moving && s.checkInFrom ? `Check in from: ${timeText(s.checkInFrom)}` : ""].filter(Boolean)] : [];
  });
  const all = [...blocks.sort((a, b) => a.at.localeCompare(b.at)).map((b) => b.lines), ...nights, jobLines(trip, people, day)].filter((x) => x.length);
  return all.length ? [[weekdayText(day)], ...all].map((x) => x.join("\n")).join("\n\n") : "";
}

/** Where they're sleeping tonight, to send. "" when it's only for planners to see, or nobody has put in where it is. `moving` is for the first night, when checking in still matters. */
export function addressMessage(s: Stay, moving: boolean): string {
  const pin = !s.address && s.lat != null && s.spot === "exact" ? mapOf(`${s.lat},${s.lng}`) : "";
  if (!s.shown || !(s.address || pin)) return "";
  const rows = arrivalRows({ ...s, doorCode: "", confirmation: "", checkOutBy: "", checkInFrom: moving ? s.checkInFrom : "" }, true).map((r) => `${r.label}: ${r.value}`), where = rows.filter((r) => r.startsWith("Address: "));
  return [`Tonight: ${s.title}`, "", ...where, ...(pin ? [...(s.town ? [`Town: ${s.town}`] : []), `On a map: ${pin}`] : []), ...rows.filter((r) => !where.includes(r))].join("\n");
}
/** What gets somebody in the door, to add to the end of that: the code, and the note about arriving, where people put codes too. */
export const howToGetIn = (s: Pick<Stay, "doorCode" | "arriveNote">): string => `${s.doorCode ? `\nDoor or lockbox code: ${s.doorCode}` : ""}${s.arriveNote ? `\n\n${s.arriveNote}` : ""}`;

/** Who owes whom, to send. The same as the page says, by name, with each payer's together. "" when everyone is even. */
export function owesMessage(trip: Pick<TripView, "title" | "people" | "off" | "costs" | "me">): string {
  const purses = pursesOf(trip.people, trip.me), all = [...trip.people, ...(trip.off ?? [])], at = (id: string) => all.findIndex((p) => p.id === id);
  // Whoever shares money is in the trip's order, so it reads the same whoever sends it.
  const name = (id: string) => names(sharing(purses, id).sort((a, b) => at(a) - at(b)).map((x) => all[at(x)]?.name ?? "Someone"));
  const owes = settleUp(trip.costs, purses);
  return owes.length ? [`Who owes whom\n${trip.title}`, owes.sort((a, b) => at(a.from) - at(b.from)).map((o) => `${name(o.from)} to ${name(o.to)}: ${money(o.cents, o.currency)}`).join("\n")].join("\n\n") : "";
}

/** Whether one thing on the plan can be sent: it's on a day, and isn't a ride, which can start at somebody's home. */
export const canSend = (i: Item): boolean => !!i.day && !isSkipped(i) && !isTaxi(i.kind);
/** The same, until it's over. */
export const stillSend = (i: Item, today: string): boolean => canSend(i) && (i.lastDay ?? addDays(i.day!, endsAfter(i))) >= today;
/** Whoever it's for, when that isn't all of them. */
export const forSome = (trip: Pick<TripView, "people">, i: Item): string => { const some = trip.people.filter((p) => i.in.includes(p.id)); return some.length < trip.people.length ? who(some) : ""; };
/** One flight, train or activity, to send to whoever is picking them up. "" for what can't be sent. */
export function itemMessage(trip: Pick<TripView, "people">, i: Item): string {
  if (!canSend(i)) return "";
  const facts = isTravel(i.kind) ? [...routeLines(i), i.at && `Leaves: ${timeText(i.at)}`, landsLine(i)]
    : [i.at && `Starts: ${timeText(i.at)}`, i.lastDay && `Last day: ${weekdayText(i.lastDay)}`, i.until && `Ends: ${timeText(i.until)}`, i.place && `Place: ${i.place}`, i.phone && `Phone number: ${i.phone}`];
  const some = forSome(trip, i);
  return [[`${i.title}${i.status === "firm" ? "" : ` (${STATUS_NAMES[i.status].toLowerCase()})`}`, weekdayText(i.day!)], [...facts, some && `Who: ${some}`].filter((x) => !!x)].filter((x) => x.length).map((x) => x.join("\n")).join("\n\n");
}
