import { payers } from "./asked.ts";
import { names } from "./names.ts";
import type { Item, Pet, PetKind, StayFacts, UsesApp, Weight } from "./types.ts";

// Pets on a trip. A pet comes with its people: it's there on the days they are and only where they sleep, they alone are asked whether it can stay, and
// they pay the fee. It isn't counted in anything else, such as a cost or the seats in a car. Airlines' and borders' rules for pets aren't checked.

export const PET_NAMES: Record<PetKind, string> = { dog: "Dog", cat: "Cat", other: "Other" };
/** "dog", or "pet" for one that's neither. */
export const petWord = (kind: PetKind): string => (kind === "other" ? "pet" : kind);
export const petNames = (pets: Pick<Pet, "name">[]): string => names(pets.map((p) => p.name));

type One = { id: string; app?: UsesApp };
/** The pets that some of these people are bringing. A copy of a trip kept from before there were pets has none. */
export const petsWith = (pets: Pet[] | undefined, people: { id: string }[]): Pet[] => (pets ?? []).filter((p) => p.people.some((id) => people.some((x) => x.id === id)));
/** Whoever is bringing it, and the planners. */
export const mayChangePet = (pet: Pick<Pet, "people">, me: string, planner: boolean): boolean => planner || pet.people.includes(me);
/** Of these people, who's bringing one. */
export const bringers = <P extends { id: string }>(pets: Pet[] | undefined, people: P[]): P[] => people.filter((x) => (pets ?? []).some((p) => p.people.includes(x.id)));
/** Who a place's pet fee is for: of the people staying there, whoever is bringing one. */
export const feePayers = <P extends One>(pets: Pet[] | undefined, here: P[]): P[] => payers(bringers(pets, here));

/** What a place's rules are asked about: dogs together, cats together, and anything else by itself, since a yes for a rabbit says nothing about a parrot. */
export const petKey = (p: Pick<Pet, "id" | "kind">): string => (p.kind === "other" ? p.id : p.kind);
export interface PetGroup { key: string; pets: Pet[] }
export const petGroups = (pets: Pet[]): PetGroup[] => [...new Set(pets.map(petKey))].map((key) => ({ key, pets: pets.filter((p) => petKey(p) === key) }));

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const subject = ({ pets: [p] }: PetGroup) => (p.kind === "other" ? { word: p.name, is: "is" } : { word: `${p.kind}s`, is: "are" });
/** "dogs are allowed", or "Clover isn't allowed" for one that's neither a dog nor a cat. */
const allowed = (g: PetGroup, yes: boolean) => { const { word, is } = subject(g); return `${word} ${is}${yes ? "" : "n't"} allowed`; };
export const allowedText = (g: PetGroup, yes: boolean): string => capital(allowed(g, yes));
export const notKnownText = (g: PetGroup): string => `We don't know if ${allowed(g, true)}`;
export const askAllowed = (g: PetGroup): string => { const { word, is } = subject(g); return `${capital(is)} ${word} allowed?`; };
/** Null while nobody has said. */
export const allowedAt = (stay: Pick<StayFacts, "pets">, g: PetGroup): "yes" | "no" | null => stay.pets?.[g.key] ?? null;

export const UNIT_NAMES: Record<Weight["unit"], string> = { lb: "Pounds", kg: "Kilograms" };
const POUNDS = 2.20462;
const inUnit = (w: Weight, unit: Weight["unit"]) => (w.unit === unit ? w.amount : unit === "lb" ? w.amount * POUNDS : w.amount / POUNDS);
/** "45 pounds". */
export const weightText = ({ amount, unit }: Weight): string => `${amount} ${unit === "lb" ? "pound" : "kilogram"}${amount === 1 ? "" : "s"}`;
/** Against the place's limit, when it has one. Null while nobody has added what the pet weighs. */
export function underLimit(stay: Pick<StayFacts, "petLimit">, p: Pick<Pet, "weight">): boolean | null {
  if (!stay.petLimit) return true;
  return p.weight ? inUnit(p.weight, stay.petLimit.unit) <= stay.petLimit.amount : null;
}
/** What it weighs, in the unit the limit is in: "about 20.4 kilograms" for one that was weighed in pounds. */
export const weighs = (w: Weight, unit: Weight["unit"]): string => (w.unit === unit ? weightText(w) : `about ${weightText({ amount: Math.round(inUnit(w, unit) * 10) / 10, unit })}`);
/** What the limit comes to for a pet that's over it, or whose weight nobody has added. */
export function limitText(stay: Pick<StayFacts, "petLimit">, p: Pick<Pet, "name" | "weight">): string {
  const limit = stay.petLimit!, over = p.weight && weighs(p.weight, limit.unit);
  return `The limit is ${weightText(limit)}, and ${over ? `${p.name} is ${over}` : `nobody has added how much ${p.name} weighs`}.`;
}
/** The pets of a group that are over a place's limit, or that it takes and nobody has weighed. While nobody knows if it takes them at all, that's what to find out first. */
export const notUnder = (stay: Pick<StayFacts, "pets" | "petLimit">, g: PetGroup): { pet: Pet; over: boolean }[] =>
  allowedAt(stay, g) === "no" ? [] : g.pets.map((pet) => ({ pet, under: underLimit(stay, pet) })).filter((x) => x.under === false || (x.under === null && allowedAt(stay, g) === "yes")).map((x) => ({ pet: x.pet, over: x.under === false }));

/** The pets someone is bringing to a place, and who pays the fee there, as it's said to them. */
export interface TheirPets { pets: Pet[]; payers: string[] }
/** `here` is who's staying there, and `name` is for saying it about them to somebody else. */
export function theirPets(pets: Pet[] | undefined, here: (One & { name: string })[], person: string, name = "you"): TheirPets {
  return { ...petsThere(pets, here, person, name), pets: petsWith(pets, here.filter((p) => p.id === person)) };
}
/** Every pet that would be there. */
export function petsThere(pets: Pet[] | undefined, here: (One & { name: string })[], me: string, name = "you"): TheirPets {
  const pay = feePayers(pets, here);
  return { pets: petsWith(pets, here), payers: [...pay.filter((p) => p.id === me).map(() => name), ...pay.filter((p) => p.id !== me).map((p) => p.name)] };
}

/** What's worth knowing before a place is booked: pets that can't stay there, that nobody has asked about, or that may be too heavy. `me` is who's reading. */
export function petDoubts(stay: Pick<StayFacts, "pets" | "petLimit">, here: { id: string; name: string }[], pets: Pet[] | undefined, me: string): string[] {
  const groups = petGroups(petsWith(pets, here));
  return [...groups.filter((g) => allowedAt(stay, g) !== "yes").map((g) => {
    const who = bringers(g.pets, here), mine = who.some((p) => p.id === me);
    return `${allowedAt(stay, g) ? allowedText(g, false) : notKnownText(g)}, and ${names([...(mine ? ["you"] : []), ...who.filter((p) => p.id !== me).map((p) => p.name)])} ${who.length > 1 || mine ? "are" : "is"} bringing ${petNames(g.pets)}.`;
  }), ...groups.flatMap((g) => notUnder(stay, g).map(({ pet }) => limitText(stay, pet)))];
}

const count = (n: number, word: string) => (n === 1 ? `a ${word}` : `${n} ${word}s`);
/** "a dog", "2 dogs and a cat". With one that's neither, they're all pets. */
export function petCount(pets: Pick<Pet, "kind">[]): string {
  if (pets.some((p) => p.kind === "other")) return count(pets.length, "pet");
  return names((["dog", "cat"] as const).flatMap((k) => { const n = pets.filter((p) => p.kind === k).length; return n ? [count(n, k)] : []; }));
}
/** "3 people and a dog coming". */
export function comingText(people: number, pets: Pick<Pet, "kind">[] = []): string {
  const who = people === 1 ? "1 person" : `${people} people`;
  return `${pets.length ? names([who, petCount(pets)]) : who} coming`;
}

/** What to ask a host while nobody knows, for a planner to send. */
export function askHost(pets: Pet[]): string {
  const notes = pets.filter((p) => p.weight || p.note).flatMap((p) => [p.weight ? `${p.name} weighs ${weightText(p.weight)}.` : "", p.note.trim() ? `${p.weight ? "" : `About ${p.name}: `}${p.note.trim().replace(/[.\s]+$/, "")}.` : ""]).filter(Boolean);
  return ["Hi!", `We'd like to bring ${petCount(pets)}.`, ...notes, `Can ${petNames(pets)} stay, and is there a pet fee or a weight limit?`].join(" ");
}

/** Which of the pets on the trip somebody has said can come to something on the plan, or can't. */
export const petsOn = (item: Pick<Item, "pets">, pets: Pet[] | undefined): { pet: Pet; can: boolean }[] => (pets ?? []).flatMap((pet) => { const said = item.pets?.[pet.id]; return said ? [{ pet, can: said === "yes" }] : []; });
export const canComeText = ({ pet, can }: { pet: Pick<Pet, "name">; can: boolean }): string => `${pet.name} ${can ? "can" : "can't"} come`;
