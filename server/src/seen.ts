import { sha256 } from "./db.ts";
import type { Share } from "../../shared/rules.ts";
import { share, sleepers } from "../../shared/rules.ts";
import { money, stepsToBed } from "../../shared/parts.ts";
import { allowedAt, feePayers, notUnder, petGroups, petsWith } from "../../shared/pets.ts";
import { named as policy, termsKnown } from "../../shared/refunds.ts";
import { dayText } from "../../shared/dates.ts";
import type { Away, Part, Pet, Photo, PhotoKind, Room, StayFacts, UsesApp } from "../../shared/types.ts";

// What somebody saw when they answered about a place. An answer keeps a name for it, and once it's different the answer doesn't count, so nobody's yes
// covers something they never saw.

export type Guest = Away & { id: string; name: string; app?: UsesApp };
const PHOTOS_FOR: Record<Part, PhotoKind[]> = { around: ["road", "above", "listing"], room: ["room"], stairs: ["stairs"], nearby: ["nearby"], pets: [], cost: [] };

const AROUND = { town: "It's in a town.", edge: "It's at the edge of a town.", alone: "It's out on its own.", unknown: "" };
const NEIGHBORS = { next: "The nearest house is right next door.", near: "You can see other houses from it.", far: "You can't see any other houses from it.", unknown: "" };
const steps = (n: number) => (n === 0 ? "no steps" : n === 1 ? "1 step" : `${n} steps`);
const AFTER = { nothing: "After that, we get nothing back.", allButOne: "After that, we lose the first night.", halfButOne: "After that, we lose one night and half of the rest." };
function refundLines(s: StayFacts): string[] {
  if (s.cancelPolicy === "none" || !termsKnown(s)) return [];
  const x = policy(s.cancelPolicy), lines: string[] = [];
  if (s.cancelBy) lines.push(`If we cancel by ${dayText(s.cancelBy)}, we get all of it back.`);
  if (s.partBy) lines.push(`If we cancel by ${dayText(s.partBy)}, we get ${s.partPercent === 50 ? "half" : `${s.partPercent}% of it`} back.`);
  if (x && !s.checkIn) {
    lines.push(`If we cancel at least ${x.full === 1 ? "a day" : `${x.full} days`} before the first night, we get all of it back.`);
    if (x.half) lines.push(`If we cancel at least ${x.half} days before, we get half back.`);
  }
  if (x) lines.push(AFTER[x.after], "Some fees may not come back.");
  return lines;
}
/**
 * A part in the sentences it was first shown in. Nobody reads these anymore (facts.ts, shared/, is what's shown), but every answer is kept by them, so
 * changing one undoes every answer about a place it's true of. A new fact goes at the end of what `partKey` puts together, and only when there is one.
 */
function firstSaid(part: Part, stay: StayFacts, room: Room | null, mine: Share | null): { lines: string[]; flags: { kind: "off" | "unknown"; title: string; text: string }[] } {
  const lines: string[] = [], flags: ReturnType<typeof firstSaid>["flags"] = [];
  const unknown = (title: string, text = "We're finding out.") => flags.push({ kind: "unknown", title, text });
  if (part === "around") {
    lines.push([AROUND[stay.around], NEIGHBORS[stay.neighbors]].filter(Boolean).join(" "), stay.aroundNote);
    if (stay.around === "unknown") unknown("We don't know what's around it yet");
    if (stay.neighbors === "unknown") unknown("We don't know how close the neighbors are");
    if (stay.spot === "rough") unknown("We don't have the exact address yet", "We'll ask you to look again once we know.");
  } else if (part === "room") {
    if (!room) unknown("Nobody has picked rooms yet", "We'll ask you to look again once we know which is yours.");
    else {
      lines.push(`You'd be in ${room.name}.`, room.bed ? `The bed: ${room.bed}.` : "", room.note);
      if (!room.bed) unknown("We don't know what bed it has");
    }
  } else if (part === "stairs") {
    if (stay.doorSteps != null) lines.push(`There are ${steps(stay.doorSteps)} at the front door.`);
    if (room?.steps != null) lines.push(room.steps ? `Then ${steps(room.steps)} up to your room.` : "Your room is on the same floor as the front door.");
    if (room && room.shower !== "unknown") lines.push(room.shower === "own" ? "You'd have your own shower." : "You'd share a shower.");
    lines.push(stay.stairsNote);
    if (stepsToBed(stay, room) == null) unknown("We don't know how many steps there are");
    if (!room || room.shower === "unknown") unknown("We don't know who shares your shower");
  } else if (part === "nearby") {
    lines.push(stay.nearbyNote);
    if (!stay.nearby.length && !stay.nearbyNote) unknown("We don't know what's nearby yet");
  } else {
    if (!mine) unknown("We don't know the price yet");
    else {
      const { cents, nights, of, uneven } = mine;
      const span = !of ? "" : uneven && nights < of ? `, for ${nights} of the ${of} nights` : `, for ${of === 1 ? "one night" : `all ${of} nights`}`;
      lines.push(`${money(cents, stay.currency)} for ${uneven ? "you" : "each person"}${span}.`, uneven ? "It's split night by night among whoever is there." : "", mine.children ? "Children aren't counted." : "", `The whole place is ${money(stay.totalCents!, stay.currency)}.`);
    }
    lines.push(...refundLines(stay), stay.costNote);
    if (stay.cancelPolicy === "none") flags.push({ kind: "off", title: "We can't get our money back", text: "Once it's booked, cancelling doesn't return anything." });
    else if (!termsKnown(stay)) unknown("We don't know if we can cancel", "We may not get our money back.");
  }
  return { lines: lines.filter(Boolean), flags };
}

/** What a place's rules for pets come to for one person, by id and not by name, so a pet or a person called something else is still what they saw. */
function petsKey(facts: StayFacts, personId: string, people: Guest[], pets: Pet[]): unknown[] {
  const here = sleepers(facts, people), mine = petGroups(petsWith(pets, here.filter((p) => p.id === personId)));
  // What a pet weighs is only there where it's over the limit. Under one, it can be corrected without asking again.
  const said = mine.map((g) => [g.key, allowedAt(facts, g), g.pets.map((p) => p.id), ...notUnder(facts, g).map((x) => [x.pet.id, x.over && x.pet.weight])]);
  // The fee isn't there when none of them can stay, and neither is who pays it while nobody knows what it is.
  const none = said.every(([, is]) => is === "no"), fee = none ? null : facts.petFeeCents;
  return ["pets", said, none ? null : (facts.petLimit ?? null), facts.petRules, fee, fee ? [facts.currency, feePayers(pets, here).map((p) => p.id)] : null];
}
const named = (what: unknown) => sha256(JSON.stringify(what)).slice(0, 16);

/** What's there to see at a place, for whoever's asking about it. */
export interface There { facts: StayFacts; rooms: Room[]; photos: Photo[]; people: Guest[]; pets: Pet[] }
/**
 * One name for everything a part shows a person: its facts, its pictures, the spot on the map. What they want is left out: changing that doesn't
 * change the place.
 */
export function partKey(part: Part, { facts, rooms, photos, people, pets }: There, personId: string): string {
  if (part === "pets") return named(petsKey(facts, personId, people, pets));
  const room = rooms.find((r) => r.people.includes(personId)) ?? null;
  const { lines, flags } = firstSaid(part, facts, room, share(facts, people, personId));
  const pics = photos.filter((p) => PHOTOS_FOR[part].includes(p.kind) && (part !== "room" || p.roomId === room?.id)).map((p) => p.id);
  const more = part === "around" ? [facts.address, facts.lat, facts.lng] : part === "nearby" ? facts.nearby : [];
  return named([lines, flags, pics, more]);
}
/**
 * The same for a hotel's one page (shared/hotel.ts), which also shows its dates, who's in the room with them, and its town while there's no address. It's
 * never the same as `partKey`, so an answer to the whole page doesn't count once the place turns out to be a house, where each part gets its own.
 */
export function hotelKey(part: Part, there: There, personId: string): string {
  const { rooms } = there, room = rooms.find((r) => r.people.includes(personId));
  // With an address, that's all the page shows of where it is, so moving its spot on the map is nothing new.
  const facts = there.facts.address ? { ...there.facts, spot: "exact" as const, lat: null, lng: null } : there.facts;
  return named(["hotel", partKey(part, { ...there, facts }, personId), part === "around" ? facts.address || facts.town : part === "room" ? [...(room?.people ?? [])].sort() : part === "cost" ? [facts.checkIn, facts.checkOut] : null]);
}
/** Whether somebody's answer is still about what's there. A hotel counts what was said about its parts one at a time, before it was one page or was down as a hotel. */
export const stillTrue = (seen: string, part: Part, there: There, personId: string): boolean => seen === partKey(part, there, personId) || (there.facts.kind === "hotel" && seen === hotelKey(part, there, personId));
/** What a hotel's whole page shows one person, sent back with the one answer. */
export const pageKey = (parts: Part[], there: There, personId: string): string => named(parts.map((p) => hotelKey(p, there, personId)));
