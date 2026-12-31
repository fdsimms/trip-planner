import type { Part } from "./types.ts";

/** Something a planner hasn't seen: a part of a place that doesn't work for someone, or their answers about dates. */
export type News = { personId: string; at: string; /** The planner who answered for them. */ by?: string | null } & (
  | { kind: "stay"; stayId: string; part: Part; answer: "unsure" | "no"; note: string }
  | { kind: "dates"; works: number; total: number }
);

const WHAT: Record<Part, string> = { around: "what's around it", room: "the bedroom", stairs: "the stairs and showers", nearby: "what's nearby", pets: "the rules for pets", cost: "the cost" };

/** "Pat: the bedroom doesn't work", for the list on Home and the email. */
export function problemLine(name: string, part: Part, answer: "unsure" | "no"): string {
  if (answer === "unsure") return `${name} isn't sure about ${WHAT[part]}`;
  return `${name}: ${WHAT[part]} ${part === "stairs" || part === "pets" ? "don't" : "doesn't"} work`;
}
