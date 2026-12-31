import type { Part, StayFacts } from "./types.ts";

/** Something a planner hasn't seen: a part of a place that doesn't work for someone, or their answers about dates. */
export type News = { personId: string; at: string; /** The planner who answered for them. */ by?: string | null } & (
  | { kind: "stay"; stayId: string; part: Part; answer: "unsure" | "no"; note: string }
  | { kind: "dates"; works: number; total: number }
);

const WHAT: Record<Part, string> = { around: "what's around it", room: "the bedroom", stairs: "the stairs and showers", nearby: "what's nearby", pets: "the rules for pets", cost: "the cost" };

const AT_A_HOTEL: Partial<Record<Part, string>> = { around: "where it is", room: "the room" };

/** "Pat: the bedroom doesn't work", for the list on Home and the email. */
export function problemLine(name: string, part: Part, answer: "unsure" | "no", kind: StayFacts["kind"]): string {
  const what = (kind === "hotel" && AT_A_HOTEL[part]) || WHAT[part];
  if (answer === "unsure") return `${name} isn't sure about ${what}`;
  return `${name}: ${what} ${part === "stairs" || part === "pets" ? "don't" : "doesn't"} work`;
}
