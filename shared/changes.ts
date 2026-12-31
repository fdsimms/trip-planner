// What changed on a trip since someone last looked: what counts as a change, how several to one thing become one, and whom each affects. The server
// writes them down (server/src/changes.ts), and what they're called is in changeWords.ts.
import { shares } from "./costs.ts";
import type { News } from "./news.ts";
import { isTaxi } from "./flights.ts";
import { yourDay } from "./rules.ts";
import { mayOpen } from "./tickets.ts";
import type { Cost, Item, ItemKind, Job, Pet, PetKind, PhoneBy, Stay, Ticket, TripView } from "./types.ts";

/** Something on a day of the plan. One that's only an idea, or on a day of the draft, isn't there yet, so it has none of these. */
export interface ItemWas { title: string; kind: ItemKind; day: string; at: string | null; until: string | null; lastDay: string | null; daysLater: number; place: string; skipped: boolean; in: string[]; out: string[] }
export interface StayWas { title: string; booked: boolean; shown: boolean; checkIn: string | null; checkOut: string | null }
export interface RoomWas { room: string; name: string }
export interface CarWas { title: string; driver: string | null; riders: string[] }
export interface RideWas { car: string; title: string; driver: string | null }
export type CostWas = Pick<Cost, "title" | "cents" | "currency" | "paidBy" | "split" | "amounts" | "payback">;
export interface DatesWas { from: string; to: string; /** How many things on the plan went back to the ideas, because their day isn't part of the trip anymore. */ ideas?: number }
export interface PersonWas { name: string; /** False once they've been taken off. Somebody the trip has never had is null. */ coming: boolean }

/** People who share their money, in the trip's order. */
export interface PurseWas { people: string[] }

/** A ticket or a PDF, and what it's on. Its file is only ever fetched by whoever can open it. */
export interface TicketWas { title: string; on: string; item: string | null; stay: string | null; personId: string | null; addedBy: string | null }

/** A pet that's coming, and who's bringing it. */
export interface PetWas { name: string; kind: PetKind; people: string[] }

/** What somebody has to do for the others. */
export type JobWas = Pick<Job, "title" | "who" | "done" | "day" | "at">;
/** Who's going to book something, and whether it still has to be. */
export interface BookingWas { title: string; who: string | null; needed: boolean }

/** Somebody's phone number, when a planner put it in for them. The number itself isn't written down. */
export type PhoneWas = PhoneBy;

interface States { phone: PhoneWas; job: JobWas; booking: BookingWas; pet: PetWas; ticket: TicketWas; purse: PurseWas; item: ItemWas; stay: StayWas; room: RoomWas; car: CarWas; ride: RideWas; cost: CostWas; dates: DatesWas; person: PersonWas }
export type What = keyof States;
/** `id` is what it's about, and what's said to have been looked at: a room goes by its place, and the dates by "dates". `who` is whose room or ride it is. */
type One<W extends What> = { what: W; id: string; who: string | null; before: States[W] | null; after: States[W] | null; by: string | null; at: string };
export type Change = { [W in What]: One<W> }[What];
export type State = States[What];
/** When the group was last sent what changed, who sent it, and the last change that was in it. */
export interface Told { at: string; by: string; upTo: string }
/** What the What changed page is sent: every change someone may see, oldest first, and for a planner every answer that still stands. */
export interface AllChanges { changes: Change[]; news: News[]; told: Told | null }

export const keyOf = (c: { what: What; id: string; who: string | null }): string => `${c.what} ${c.id} ${c.who ?? ""}`;
export const rideOf = (person: string): string => `ride-${person}`;

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Whether somewhere to meet is another place, and not the same one typed better: "The wharf" and "The wharf, Gull Cove" are one. */
export function movedPlace(a: string, b: string): boolean {
  const [x, y] = [plain(a), plain(b)];
  return !!x && !!y && !x.includes(y) && !y.includes(x);
}
export const dayMoved = (a: ItemWas, b: ItemWas) => a.day !== b.day || a.lastDay !== b.lastDay;
/** Who's in a taxi. For anything else on the plan, who's in is what each of them says themselves. */
const inIt = (s: ItemWas): string => (isTaxi(s.kind) ? [...s.in].sort().join() : "");
const partsOf = (c: CostWas) => JSON.stringify([...shares(c)].sort());

type Named = { id: string; name: string; purse?: string | null; phoneBy?: PhoneBy | null };
type Whole = Pick<TripView, "startsOn" | "endsOn" | "cars" | "costs"> & { people: Named[]; off?: Named[]; pets?: Pet[]; jobs?: Job[]; tickets?: Ticket[]; items: Omit<Item, "talk">[]; stays: Pick<Stay, "id" | "title" | "booked" | "shown" | "checkIn" | "checkOut" | "rooms">[] };
type Now = { what: What; id: string; who: string | null; state: State };
/** Everything on a trip that people are told about when it changes, as it is now. */
export function statesOf(trip: Whole): Map<string, Now> {
  const out = new Map<string, Now>();
  const put = <W extends What>(what: W, id: string, who: string | null, state: States[W]) => out.set(keyOf({ what, id, who }), { what, id, who, state });
  if (trip.startsOn && trip.endsOn) put("dates", "dates", null, { from: trip.startsOn, to: trip.endsOn });
  for (const p of trip.people) put("person", p.id, null, { name: p.name, coming: true });
  for (const p of trip.people) if (p.phoneBy) put("phone", p.id, p.id, p.phoneBy);
  for (const p of trip.off ?? []) put("person", p.id, null, { name: p.name, coming: false });
  for (const { id, name, kind, people } of trip.pets ?? []) put("pet", id, null, { name, kind, people });
  for (const i of trip.items) if (i.day) put("item", i.id, null, { title: i.title, kind: i.kind, day: i.day, at: i.at, until: i.until, lastDay: i.lastDay, daysLater: i.daysLater, place: i.place, skipped: i.status === "skipped", in: i.in, out: i.out });
  for (const i of trip.items) put("booking", i.id, null, { title: i.title, who: i.booker, needed: i.book });
  for (const { id, title, who, done, day, at } of trip.jobs ?? []) put("job", id, null, { title, who, done, day, at });
  for (const t of trip.tickets ?? []) {
    const on = trip.items.find((i) => i.id === t.itemId)?.title ?? trip.stays.find((s) => s.id === t.stayId)?.title ?? "";
    put("ticket", t.id, null, { title: t.title, on, item: t.itemId, stay: t.stayId, personId: t.personId, addedBy: t.addedBy });
  }
  const coming = new Set(trip.people.map((p) => p.id));
  for (const s of trip.stays) {
    put("stay", s.id, null, { title: s.title, booked: s.booked, shown: s.shown, checkIn: s.checkIn, checkOut: s.checkOut });
    // Until it's booked, who sleeps where is only a suggestion, and until it's shown only planners know of it.
    if (s.booked && s.shown) for (const r of s.rooms) for (const p of r.people) if (coming.has(p)) put("room", s.id, p, { room: r.id, name: r.name });
  }
  for (const c of trip.cars) {
    put("car", c.id, null, { title: c.title, driver: c.driver, riders: c.riders });
    for (const p of c.riders) if (coming.has(p)) put("ride", rideOf(p), p, { car: c.id, title: c.title, driver: c.driver });
  }
  for (const { id, title, cents, currency, paidBy, split, amounts, payback } of trip.costs) put("cost", id, null, { title, cents, currency, paidBy, split, amounts, payback });
  for (const purse of new Set(trip.people.map((p) => p.purse))) {
    const people = trip.people.filter((p) => p.purse === purse).map((p) => p.id);
    if (purse && people.length > 1) put("purse", purse, null, { people });
  }
  return out;
}
/** What one press changed. What only follows from something else in it isn't listed again: the plan moving with the dates, a bed or a seat that's free
 *  because its person isn't coming, their pet, a ride in a car that's gone, or a room at a place that isn't booked anymore. */
export function changesBetween(was: Map<string, Now>, now: Map<string, Now>): (Now & { before: State | null; after: State | null })[] {
  const out: (Now & { before: State | null; after: State | null })[] = [];
  const both = (key: string) => was.has(key) && now.has(key);
  const comingStill = (p: string) => [was, now].every((m) => (m.get(keyOf({ what: "person", id: p, who: null }))?.state as PersonWas | undefined)?.coming);
  const booked = (id: string) => [was, now].every((m) => { const s = m.get(keyOf({ what: "stay", id, who: null }))?.state as StayWas | undefined; return !!s?.booked && s.shown; });
  const [from, to] = [was, now].map((m) => m.get("dates dates ")?.state as DatesWas | undefined);
  const newDates = !same("dates", from ?? null, to ?? null);
  for (const key of new Set([...was.keys(), ...now.keys()])) {
    const [x, y] = [was.get(key), now.get(key)], one = (y ?? x)!;
    const [before, after] = [x?.state ?? null, y?.state ?? null];
    const shown = one.what === "stay" && !!(before as StayWas | null)?.booked && !!(after as StayWas | null)?.booked && (before as StayWas).shown !== (after as StayWas).shown;
    if (same(one.what, before, after) && !shown) continue;
    if (one.what === "item" && newDates) continue;
    // Out of a taxi because they aren't coming.
    if (one.what === "item" && before && after && inIt(before as ItemWas) !== inIt(after as ItemWas)) {
      const [x, y] = [before, after] as [ItemWas, ItemWas], moved = [...x.in, ...y.in].filter((p) => x.in.includes(p) !== y.in.includes(p));
      if (!moved.some(comingStill) && same("item", { ...x, in: [] }, { ...y, in: [] })) continue;
    }
    if (one.what === "ticket" && !after) {
      // Along with what it was on.
      const t = before as TicketWas, on = keyOf(t.item ? { what: "item", id: t.item, who: null } : { what: "stay", id: t.stay!, who: null });
      if (was.has(on) && !now.has(on)) continue;
    }
    // Taking it off the plan says so itself.
    if (one.what === "booking" && !after) continue;
    if (one.what === "phone" && !comingStill(one.who!)) continue;
    // Nobody is doing it because whoever was isn't coming, or they are after all.
    if (one.what === "booking" || (one.what === "job" && before && after)) {
      const [x, y] = [before, after] as [BookingWas | JobWas | null, BookingWas | JobWas], moved = [x?.who, y.who].filter((p) => p != null);
      if (x && x.who !== y.who && !moved.some(comingStill) && same(one.what, x, { ...y, who: x.who })) continue;
    }
    // A pet comes and goes with whoever is bringing it.
    if (one.what === "pet" && ![before, after].every((s) => !s || (s as PetWas).people.some(comingStill))) continue;
    if (one.what === "purse" && ![before, after].every((s) => !s || (s as PurseWas).people.every(comingStill))) continue;
    if (one.what === "room" && (!comingStill(one.who!) || !booked(one.id))) continue;
    if (one.what === "ride") {
      const car = keyOf({ what: "car", id: (before as RideWas | null)?.car ?? (after as RideWas).car, who: null });
      const drives = !after && [...now.values()].some((c) => c.what === "car" && (c.state as CarWas).driver === one.who);
      if (!comingStill(one.who!) || !both(car) || drives) continue;
    }
    if (one.what === "dates") {
      const ideas = [...was.keys()].filter((k) => k.startsWith("item ") && !now.has(k)).length;
      out.push({ ...one, before, after: after && ideas ? { ...(after as DatesWas), ideas } : after });
      continue;
    }
    out.push({ ...one, before, after });
  }
  return out;
}

/** Whether nothing anyone needs to hear about is different. A better name, a note or an end time filled in isn't a change. */
export function same<W extends What>(what: W, a: States[W] | null, b: States[W] | null): boolean;
export function same(what: What, a: State | null, b: State | null): boolean {
  // A place that isn't booked is only one they're thinking about.
  if (what === "stay") {
    const [x, y] = [a, b].map((s) => ((s as StayWas | null)?.booked ? (s as StayWas) : null));
    return x && y ? x.checkIn === y.checkIn && x.checkOut === y.checkOut : !x && !y;
  }
  if (what === "person") return !!(a as PersonWas | null)?.coming === !!(b as PersonWas | null)?.coming;
  if (what === "phone") return (a as PhoneWas | null)?.at === (b as PhoneWas | null)?.at;
  // Who else is bringing it, or what it's called, isn't news to the others.
  if (what === "pet") return !a === !b;
  // Something new with nobody booking it is only news as something new.
  if (what === "booking" && !a) return !(b as BookingWas | null)?.who;
  if (!a || !b) return a === b;
  switch (what) {
    case "item": {
      const [x, y] = [a, b] as [ItemWas, ItemWas];
      if (x.skipped && y.skipped) return true;
      return x.skipped === y.skipped && !dayMoved(x, y) && x.at === y.at && (!x.until || !y.until || x.until === y.until) && !movedPlace(x.place, y.place)
        // A taxi's name says which one it is and where it goes.
        && inIt(x) === inIt(y) && (!isTaxi(y.kind) || x.title === y.title);
    }
    case "job": {
      const [x, y] = [a, b] as [JobWas, JobWas];
      return x.who === y.who && x.done === y.done && x.day === y.day && x.at === y.at;
    }
    case "booking": {
      const [x, y] = [a, b] as [BookingWas, BookingWas];
      return x.who === y.who && (x.needed === y.needed || !x.who);
    }
    case "ticket": return (a as TicketWas).personId === (b as TicketWas).personId;
    case "room": return (a as RoomWas).room === (b as RoomWas).room;
    case "car": return (a as CarWas).driver === (b as CarWas).driver;
    case "ride": return (a as RideWas).car === (b as RideWas).car;
    case "cost": {
      const [x, y] = [a, b] as [CostWas, CostWas];
      return x.cents === y.cents && x.currency === y.currency && x.paidBy === y.paidBy && partsOf(x) === partsOf(y);
    }
    case "purse": return JSON.stringify((a as PurseWas).people) === JSON.stringify((b as PurseWas).people);
    case "dates": return (a as DatesWas).from === (b as DatesWas).from && (a as DatesWas).to === (b as DatesWas).to;
  }
}

// When one press changed several things, the reason comes before what followed from it: the new dates, then who left, then their car and the costs.
const ORDER: What[] = ["dates", "person", "phone", "pet", "stay", "item", "booking", "job", "ticket", "room", "car", "ride", "purse", "cost"];
/** Newest first. */
export const newestFirst = (a: Change, b: Change): number => b.at.localeCompare(a.at) || ORDER.indexOf(a.what) - ORDER.indexOf(b.what);
/** Somebody new. It isn't a change to anyone's plans, and is only written down so that adding someone by mistake and taking them off again comes to nothing. */
const isNewcomer = (c: Change) => c.what === "person" && !c.before;
/** What says "added it" when it's new, so it needs whoever added it, not whoever changed it after that. */
const ADDED: ReadonlySet<What> = new Set<What>(["item", "stay", "car", "cost", "ticket", "pet"]);
/** One for each thing: where it is now, and where it was before the first of them. One that was changed back isn't there. `rows` are oldest first. */
export function fold(rows: Change[]): Change[] {
  const out = new Map<string, Change>();
  for (const c of rows) {
    const was = out.get(keyOf(c));
    out.set(keyOf(c), was ? ({ ...c, before: was.before, by: !was.before && c.after && ADDED.has(c.what) ? was.by : c.by } as Change) : c);
  }
  return [...out.values()].filter((c) => !isNewcomer(c) && !same(c.what, c.before, c.after)).sort(newestFirst);
}

export type ChangeTrip = Pick<TripView, "id" | "startsOn" | "endsOn" | "me" | "people" | "off" | "pets" | "items" | "stays" | "cars" | "costs" | "tickets" | "jobs">;
/** Something on the plan as it was, to ask the plan's own rules about. */
export const asItem = (id: string, s: ItemWas): Item => ({ ...s, id, status: s.skipped ? "skipped" : "firm", draftDay: null } as unknown as Item);

/** The changes as people who aren't planning the trip get them: a place that only planners can see isn't there at all, and one that's shown to them later is
 *  new then. A ticket that somebody can't open isn't there either. `hidden` is the places only planners can see now, and `me` who's reading, or null for a
 *  text that goes to everyone. */
export function asGuests(rows: Change[], hidden: ReadonlySet<string>, me: string | null): Change[] {
  const known = (s: StayWas | null) => (s?.shown ? s : null);
  const open = (t: TicketWas | null) => (t && !hidden.has(t.stay ?? "") && mayOpen(t, { id: me ?? "", planner: false }) ? t : null);
  return rows.filter((c) => !hidden.has(c.id)).map((c) => (c.what === "stay" ? { ...c, before: known(c.before), after: known(c.after) } : c.what === "ticket" ? { ...c, before: open(c.before), after: open(c.after) } : c))
    .filter((c) => c.what !== "ticket" || c.before || c.after);
}
/** Without what something else has changed since: a move that the new dates undid, or a room at a place that isn't booked anymore. That's in the list by itself. */
export const stillSo = (changes: Change[], now: Map<string, Now>): Change[] => changes.filter((c) => same(c.what, c.after, now.get(keyOf(c))?.state ?? null));

/**
 * Whether someone who isn't planning the trip is told about it on their Home (the owner's choice, 30 December 2026, over telling everyone everything):
 * what's on their own plan, their room and ride, costs they have a part in, where everyone stays, the dates, who isn't coming, and which pets are. Planners are told everything.
 */
export function affects(c: Change, me: string, trip: ChangeTrip): boolean {
  switch (c.what) {
    case "item": {
      const person = trip.people.find((p) => p.id === me);
      if (!person) return false;
      const others = trip.items.filter((i) => i.id !== c.id), now = trip.items.find((i) => i.id === c.id);
      // On their day as it is now, or as it was: something that moved to a day they aren't there for was still theirs.
      const theirs = (i: Item) => yourDay([...others, i], person, trip.people).mine.includes(i);
      return [now?.day ? now : c.after && asItem(c.id, c.after), c.before && asItem(c.id, c.before)].some((i) => !!i && theirs(i));
    }
    // Theirs, or everyone's. One they added for somebody else is that person's.
    case "ticket": return [c.before, c.after].some((s) => s && (!s.personId || s.personId === me));
    // Their own. That somebody else is doing one is on the list, for whoever wants to know.
    case "job": case "booking": return [c.before, c.after].some((s) => s?.who === me);
    case "room": case "phone": return c.who === me;
    case "ride": return c.who === me || c.before?.driver === me || c.after?.driver === me;
    case "car": return [c.before, c.after].some((s) => s && (s.driver === me || s.riders.includes(me)));
    case "cost": return [c.before, c.after].some((s) => s && (s.paidBy === me || s.split.includes(me)));
    case "purse": return [c.before, c.after].some((s) => s?.people.includes(me));
    default: return true;
  }
}

