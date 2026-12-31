import { refunds } from "./facts.ts";
import type { Answer, GivenAnswer, Part, StayFacts } from "./types.ts";

// A hotel is one page with one answer (the owner's choice, 31 December 2026, over a page and an answer for each part, which is how every other place is
// answered). Everything they're saying yes to is on that page, above the buttons. If it doesn't work for them, they say which of these it is, so it's still
// kept by part: that's what planners are told, and what a change to the hotel is asked about again.

export const isHotel = (stay: Pick<StayFacts, "kind">): boolean => stay.kind === "hotel";

export const BOTHERS = [
  { key: "where", label: "Where it is", parts: ["around", "nearby"] },
  { key: "room", label: "The room", parts: ["room", "stairs"] },
  { key: "pets", label: "The rules for pets", parts: ["pets"] },
  { key: "cost", label: "What it costs", parts: ["cost"] },
] as const satisfies readonly { key: string; label: string; parts: readonly Part[] }[];
export type Bother = (typeof BOTHERS)[number]["key"];

/** What there is to pick from, of the parts somebody is being asked about, with the one it's kept on. */
export const bothersOf = (parts: Part[]): { key: Bother; label: string; part: Part }[] =>
  BOTHERS.flatMap(({ key, label, parts: its }) => { const part = its.find((p) => parts.includes(p)); return part ? [{ key, label, part }] : []; });

export interface HotelAnswer { answer: Answer; bothers: Bother[]; note: string }
/** The one answer that what somebody said about these parts comes to, or null while there's one with no answer that counts. `given` is that person's alone. */
export function hotelAnswer(parts: Part[], given: GivenAnswer[]): HotelAnswer | null {
  const now = given.filter((a) => !a.stale);
  if (parts.some((p) => !now.some((a) => a.part === p))) return null;
  const not = now.filter((a) => parts.includes(a.part) && a.answer !== "works");
  return { answer: not.some((a) => a.answer === "no") ? "no" : not.length ? "unsure" : "works", bothers: BOTHERS.filter((b) => b.parts.some((p) => not.some((a) => a.part === p))).map((b) => b.key), note: not.map((a) => a.note).filter(Boolean).join("\n") };
}

/** Under the question about a place. For a hotel it's how long there still is to cancel it, when that's known. */
export function whyNow(stay: StayFacts, again: boolean, today: string): string {
  const plain = "See if it's right for you.";
  if (again) return "Something changed since you looked.";
  if (!isHotel(stay)) return plain;
  const [first] = refunds(stay, today);
  return first && / until$/.test(first.label) ? `${first.label} ${first.value.replace(/^A day/, "a day")}` : plain;
}
export const worksForYou = (stay: Pick<StayFacts, "title">): string => `Does ${stay.title} work for you?`;
/** Why nobody has to answer anymore, for the row that still lets them. */
export const noNeed = (started: boolean): string => (started ? "The trip has started, so nobody has to answer" : "The money can't come back now, so nobody has to answer");
