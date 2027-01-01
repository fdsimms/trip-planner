import { dayText, nightsBetween, rangeText, timeText } from "./dates.ts";
import { AROUND, bookedOn, CLOSE, KIND_TEXT, climbing, closeness, costing, isPlaced, money, short, showering, steps, stepsToBed, surroundings, UNKNOWN, type Is } from "./parts.ts";
import { allowedAt, notUnder, petGroups, petNames, weighs, weightText, type TheirPets } from "./pets.ts";
import { names } from "./names.ts";
import { refundRows, termsKnown } from "./refunds.ts";
import type { Rates } from "./rates.ts";
import type { Share } from "./rules.ts";
import { beside, maxOf, needsRate, perNight } from "./spend.ts";
import type { Part, Room, StayFacts, Wants } from "./types.ts";

// What's known about a place, as labels and values (the owner's choice, 31 December 2026, over sentences). What nobody has added is a row too, that says so.
// Only what somebody typed stays in their own words.

export interface Row {
  label: string;
  value: string;
  is?: Is;
  /** Who it names, by id, to show each with their initial. */
  people?: string[];
  /** Whose line it is, by id, for their circle before the label. */
  who?: string;
  big?: true;
  /** Something to copy or read out, such as a door code. */
  code?: true;
}
export interface Facts {
  /** What they asked for, with how the place does on each. */
  asked: Row[];
  rows: Row[];
  notes: string[];
}

/** Who it's for, and what's worked out for them. `rates` is only for a place in another currency than what they can spend is in. `name` is for a planner who's going through it with somebody else. */
export interface Looker { room: Room | null; wants: Wants | null; mine: Share | null; pets: TheirPets | null; today: string; rates: Rates | null; name?: string }

export const row = (label: string, value: string | null | undefined, is: Is = null): Row => (value ? { label, value, ...(is ? { is } : {}) } : { label, value: UNKNOWN, is: "unknown" });
const count = (n: number | null) => (n == null ? null : n ? String(n) : "None");
const kept = (all: (Row | false | null | "")[]): Row[] => all.filter((r): r is Row => !!r);
/** "Your part", or "Kit's part". */
export const whose = (name: string | undefined, what: string): string => `${name ? `${name}'s` : "Your"} ${what}`;

const ASKED_IN: Partial<Record<Part, ("around" | "neighbors" | "stairs" | "shower" | "spend")[]>> = { around: ["around", "neighbors"], stairs: ["stairs", "shower"], cost: ["spend"] };
/** "Up to $120 a night", and what it would be. In another currency it's rough, and while there are no rates it's only what the place says. */
function spendRow(stay: StayFacts, { wants, mine, rates }: Looker): Row | null {
  const max = maxOf(wants?.spend), b = beside(wants?.spend, mine, stay.currency, rates), write = needsRate(wants?.spend, stay.currency) ? money : short;
  if (!max) return null;
  const night = !b ? null : b.at == null ? money(b.night, stay.currency) : `${b.about ? "About " : ""}${write(b.at, max.currency)}`;
  return { ...row(`Up to ${write(max.max, max.currency)} a night`, night), ...(night ? { is: costing(stay, wants, mine, rates) } : {}) };
}
/** What somebody asked for that one of these parts answers. What they said doesn't matter to them isn't there. */
export function askedRows(parts: Part[], stay: StayFacts, looker: Looker): Row[] {
  const { room, wants, name } = looker;
  const n = stepsToBed(stay, room), on = parts.flatMap((p) => ASKED_IN[p] ?? []);
  const does = (label: string, is: Is, value: string) => row(label, is === "unknown" ? null : is ? value : "Yes", is);
  return kept([
    on.includes("around") && wants?.around === "town" && does("In a town", surroundings(stay, wants), AROUND[stay.around]),
    on.includes("around") && wants?.around === "nature" && does("In nature", surroundings(stay, wants), AROUND[stay.around]),
    on.includes("neighbors") && wants?.neighbors === "far" && does("Not close to other houses", closeness(stay, wants), CLOSE[stay.neighbors]),
    on.includes("stairs") && wants?.stairs === "few" && row("Few stairs", n == null ? null : n ? steps(n) : "No steps", climbing(stay, room, wants)),
    on.includes("shower") && wants?.shower === "own" && does(name ? "Their own shower" : "Your own shower", showering(room, wants), "Shared"),
    on.includes("spend") && spendRow(stay, looker),
  ]);
}

const nearbyRows = (stay: StayFacts): Row[] => stay.nearby.map((n) => row(n.what, `${n.minutes} min ${n.how}`));
const showerText = (room: Room | null, name?: string) => (!room || room.shower === "unknown" ? null : room.shower === "shared" ? "Shared" : name ? "Their own" : "Your own");

const wholeOf = (stay: StayFacts) => (stay.kind === "hotel" ? "All the rooms" : "The whole place");
function costRows(stay: StayFacts, { mine, name, today }: Looker): Row[] {
  const cents = (n: number) => money(n, stay.currency), night = perNight(mine);
  return kept([
    ...(mine
      ? [{ ...row(whose(name, "part"), cents(mine.cents)), big: true as const }, night != null && mine.nights > 1 && row(`For ${name ?? "you"}, a night`, cents(night)), mine.of > 0 && (mine.uneven ? row(whose(name, "nights"), `${mine.nights} of ${mine.of}`) : row("Nights", String(mine.of))),
          mine.uneven && row("How it's split", "Night by night"), !!mine.children && row("Children", "Don't pay"), row(wholeOf(stay), cents(stay.totalCents!))]
      : [row("Price", stay.totalCents == null ? null : cents(stay.totalCents))]),
    ...refunds(stay, today),
  ]);
}
/** The days to cancel by, with a row that says so while nobody knows. */
export const refunds = (stay: StayFacts, today: string): Row[] => refundRows(stay, today).map((r) => row(r.label, r.value, r.is));

/** What's known about pets at a place, for some of them. The fee is left out where none can stay, since nobody would pay it. `paid` is what has been paid of it. */
export function petRows(stay: StayFacts, { pets, payers }: TheirPets, paid: number | "all" | null = null): Row[] {
  const groups = petGroups(pets), can = groups.some((g) => allowedAt(stay, g) !== "no"), fee = stay.petFeeCents, anyKnown = groups.some((g) => allowedAt(stay, g) === "yes");
  return kept([
    ...groups.map((g) => { const is = allowedAt(stay, g); return row(`${g.pets[0].kind === "other" ? g.pets[0].name : g.key === "dog" ? "Dogs" : "Cats"} allowed`, is && (is === "yes" ? "Yes" : "No"), is === "no" ? "off" : null); }),
    can && !!stay.petLimit && row("Weight limit for each", weightText(stay.petLimit)),
    ...groups.flatMap((g) => notUnder(stay, g)).map(({ pet, over }) => row(`${pet.name}'s weight`, over ? `${capital(weighs(pet.weight!, stay.petLimit!.unit))}, over the limit` : null, over ? "off" : null)),
    (anyKnown || (can && fee != null)) && row("Pet fee", fee == null ? null : fee ? money(fee, stay.currency) : "None"),
    can && !!fee && payers.length > 0 && row("Who pays it", capital(names(payers))),
    paid != null && row("Pet fee paid", paid === "all" ? "All of it" : money(paid, stay.currency)),
  ]);
}
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One part of a place, for the page where it's looked at. */
export function partFacts(part: Part, stay: StayFacts, looker: Looker): Facts {
  const { room, name } = looker;
  const say = (rows: (Row | false)[], ...notes: string[]): Facts => ({ asked: askedRows([part], stay, looker), rows: kept(rows), notes: notes.filter((n) => n.trim()) });
  if (part === "around")
    return say([row("What's around it", AROUND[stay.around]), row("Nearest house", CLOSE[stay.neighbors]), isPlaced(stay) ? (!!stay.address || stay.lat == null) && row("Address", stay.address) : row("Exact address", null)], stay.aroundNote);
  if (part === "room") return room ? say([row("Room", room.name), row("Bed", room.bed)], room.note) : say([row(whose(name, "room"), null)]);
  if (part === "stairs") return say([row("Steps at the front door", count(stay.doorSteps)), row(`Steps up to ${name ? `${name}'s` : "your"} room`, count(room?.steps ?? null)), row("Shower", showerText(room, name))], stay.stairsNote);
  if (part === "nearby") return say(stay.nearby.length || stay.nearbyNote ? nearbyRows(stay) : [row("What's nearby", null)], stay.nearbyNote);
  if (part === "pets") return say(looker.pets ? petRows(stay, looker.pets) : [], stay.petRules);
  return say(costRows(stay, looker), stay.costNote);
}
/** "Can Biscuit stay?", or the part's own name. */
export const petTitle = (pets: TheirPets): string => `Can ${petNames(pets.pets)} stay?`;

export interface Section extends Omit<Facts, "asked"> { title: string; part?: Part }
/**
 * Everything on a hotel's one page (hotel.ts), above the answer. Nobody can say how close the neighbors are to a hotel, or how many steps are at its door, so what
 * nobody has added about those is left out, unless this person asked for it: then it's in what they asked for (the owner's choice, 31 December 2026).
 */
export function hotelPage(stay: StayFacts, looker: Looker, me: string): { asked: Row[]; sections: Section[] } {
  const { room, pets, name } = looker, sharing = room?.people.filter((p) => p !== me) ?? [], notes = (...all: (string | undefined)[]) => all.filter((n): n is string => !!n?.trim());
  const dates = stay.checkIn && stay.checkOut ? [row("Dates", rangeText(stay.checkIn, stay.checkOut)), row("Nights", String(nightsBetween(stay.checkIn, stay.checkOut)))] : stay.checkIn ? [row("First night", dayText(stay.checkIn))] : [row("Dates", null)];
  return {
    asked: askedRows(["around", "stairs", "cost"], stay, looker),
    sections: [
      { title: "", rows: dates, notes: [] },
      { title: "Where it is", part: "around", notes: notes(stay.aroundNote, stay.nearbyNote), rows: kept([
        !stay.address && !!stay.town && row("Town", stay.town), row("Address", stay.address), stay.around !== "unknown" && row("What's around it", AROUND[stay.around]), stay.neighbors !== "unknown" && row("Nearest house", CLOSE[stay.neighbors]), ...nearbyRows(stay)]) },
      { title: whose(name, "room"), part: "room", notes: notes(room?.note, stay.stairsNote), rows: room
        ? kept([row("Room", room.name), row("Beds", room.bed), sharing.length > 0 && { ...row("Sharing with", sharing.join()), people: sharing }, stay.doorSteps != null && row("Steps at the front door", count(stay.doorSteps)), room.steps != null && row(`Steps up to ${name ? `${name}'s` : "your"} room`, count(room.steps)), room.shower !== "unknown" && row("Shower", showerText(room, name))])
        : kept([row("Room", null), stay.doorSteps != null && row("Steps at the front door", count(stay.doorSteps))]) },
      ...(pets?.pets.length ? [{ title: petTitle(pets), part: "pets" as const, rows: petRows(stay, pets), notes: notes(stay.petRules) }] : []),
      // How many nights is already at the top.
      { title: "What it costs", part: "cost", rows: costRows(stay, looker).filter((r) => r.label !== "Nights"), notes: notes(stay.costNote) },
    ],
  };
}

/** The top of a place's own page. `who` is the people staying there, for a place that isn't everyone's, and `paid` what has been paid of it already. */
export function placeRows(stay: StayFacts, { who, mine, paid, today }: { who: string[] | null; mine: Share | null; paid: number | "all" | null; today: string }): Row[] {
  const cents = (n: number) => money(n, stay.currency);
  return kept([
    stay.kind !== "unknown" && row("Kind", KIND_TEXT[stay.kind]), row("Status", stay.booked ? "Booked" : "Not booked"), !!bookedOn(stay) && row(stay.booked ? "Booked on" : "Listed on", bookedOn(stay)),
    !!stay.checkIn && !!stay.checkOut && row("Dates", rangeText(stay.checkIn, stay.checkOut)),
    !!who && { ...row("Staying here", who.length ? who.join() : "Nobody is picked"), ...(who.length ? { people: who } : {}) },
    !!mine && mine.cents !== stay.totalCents && row("Your part", cents(mine.cents)), stay.totalCents != null && row(wholeOf(stay), cents(stay.totalCents)), paid != null && row("Paid", paid === "all" ? "All of it" : cents(paid)),
    // Whether the money comes back matters once there's something to cancel.
    ...(termsKnown(stay) || stay.booked ? refunds(stay, today) : []),
  ]);
}
/** What gets somebody in the door, and out in time. */
export const arrivalRows = (stay: StayFacts, times: boolean): Row[] => kept([
  times && !!stay.checkInFrom && row("Check in from", timeText(stay.checkInFrom)), times && !!stay.checkOutBy && row("Check out by", timeText(stay.checkOutBy)), !!stay.address && row("Address", stay.address),
  ...([["Door or lockbox code", stay.doorCode], ["Phone number", stay.phone], ["Confirmation number", stay.confirmation]] as const).map(([label, v]) => !!v && { ...row(label, v), code: true as const }),
]);
