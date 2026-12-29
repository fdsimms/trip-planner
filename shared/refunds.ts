import { addDays, dayText } from "./dates.ts";
import type { StayFacts } from "./types.ts";

// Whether a place can be cancelled, and by when. The named policies are Airbnb's and Vrbo's standard ones for short stays;
// their days are counted back from the first night. Every screen, the server and Claude's tools ask here.

export type Site = "Airbnb" | "Vrbo";
interface Policy {
  site: Site;
  name: string;
  /** Days before the first night: all of it back, then half of it back. */
  full: number;
  half?: number;
  /** What happens once those have passed. */
  then: string;
}
const NOTHING = "After that, we get nothing back.";
const POLICIES = {
  "airbnb-flexible": { site: "Airbnb", name: "Flexible", full: 1, then: "After that, we lose the first night." },
  "airbnb-moderate": { site: "Airbnb", name: "Moderate", full: 5, then: "After that, we lose one night and half of the rest." },
  "airbnb-limited": { site: "Airbnb", name: "Limited", full: 14, half: 7, then: NOTHING },
  "airbnb-firm": { site: "Airbnb", name: "Firm", full: 30, half: 7, then: NOTHING },
  "vrbo-relaxed": { site: "Vrbo", name: "Relaxed", full: 14, half: 7, then: NOTHING },
  "vrbo-moderate": { site: "Vrbo", name: "Moderate", full: 30, half: 14, then: NOTHING },
  "vrbo-firm": { site: "Vrbo", name: "Firm", full: 60, half: 30, then: NOTHING },
  "vrbo-strict": { site: "Vrbo", name: "Strict", full: 60, then: NOTHING },
} satisfies Record<string, Policy>;

type Named = keyof typeof POLICIES;
/** "" is nobody knows, "custom" is dates typed in, "none" is nothing back. */
export const CANCEL_POLICIES = ["", "custom", "none", ...(Object.keys(POLICIES) as Named[])] as const;
export type CancelPolicy = (typeof CANCEL_POLICIES)[number];

const named = (p: CancelPolicy): Policy | null => (p in POLICIES ? POLICIES[p as Named] : null);
export const policySite = (p: CancelPolicy): Site | null => named(p)?.site ?? null;
/** The policies to offer for a place booked on `on` (bookedOn, shared/parts.ts). */
export const policiesFor = (on: string): CancelPolicy[] => (Object.keys(POLICIES) as Named[]).filter((k) => POLICIES[k].site.toLowerCase() === on.trim().toLowerCase().replace(/\.com$/, ""));
export const policyName = (p: CancelPolicy) => named(p)?.name ?? (p === "none" ? "No refund" : p === "custom" ? "Something else" : "Don't know");
export const policyText = (p: CancelPolicy) => {
  const x = named(p);
  if (!x) return p === "none" ? "Nothing back once it's booked" : p === "custom" ? "Type the dates yourself" : "";
  const days = (n: number) => (n === 1 ? "a day" : `${n} days`);
  return `All back until ${days(x.full)} before${x.half ? `, then half until ${days(x.half)}` : ""}`;
};
export const GRACE = "Airbnb also gives all of it back for 24 hours after booking, if you book at least 7 days before the first night.";
/** Airbnb has other rules from this many nights. */
export const LONG_STAY = 28;

/** The last days a named policy gives money back, or nulls while the first night isn't known. */
export function policyDays(p: CancelPolicy, checkIn: string | null): { cancelBy: string | null; partBy: string | null; partPercent: number | null } {
  const x = named(p);
  // Airbnb counts back from the hour you arrive, so the day before is the last one that's safe all day.
  // Vrbo takes a cancellation until the end of its last day.
  const last = (before: number) => (checkIn ? addDays(checkIn, -before - (x?.site === "Airbnb" ? 1 : 0)) : null);
  return { cancelBy: x ? last(x.full) : null, partBy: x?.half ? last(x.half) : null, partPercent: x?.half ? 50 : null };
}

type Terms = Pick<StayFacts, "cancelPolicy" | "cancelBy" | "partBy" | "partPercent" | "checkIn">;
/** Whether anyone knows what cancelling would get back. */
export const termsKnown = (s: Terms) => (s.cancelPolicy === "" || s.cancelPolicy === "custom" ? !!(s.cancelBy || s.partBy) : true);
const partOf = (percent: number) => (percent === 50 ? "half" : `${percent}% of it`);

/** What a person is told. Nothing here depends on today, so an answer about it stays good until the terms change. */
export function refundLines(s: Terms): string[] {
  if (s.cancelPolicy === "none" || !termsKnown(s)) return [];
  const x = named(s.cancelPolicy);
  const lines: string[] = [];
  if (s.cancelBy) lines.push(`If we cancel by ${dayText(s.cancelBy)}, we get all of it back.`);
  if (s.partBy) lines.push(`If we cancel by ${dayText(s.partBy)}, we get ${partOf(s.partPercent!)} back.`);
  if (x && !s.checkIn) {
    lines.push(`If we cancel at least ${x.full === 1 ? "a day" : `${x.full} days`} before the first night, we get all of it back.`);
    if (x.half) lines.push(`If we cancel at least ${x.half} days before, we get half back.`);
  }
  if (x) lines.push(x.then, "Some fees may not come back.");
  return lines;
}

/** A few words, for a table or a list. "" when nobody knows. */
export function refundShort(s: Terms): string {
  if (s.cancelPolicy === "none") return "No refund";
  if (!termsKnown(s)) return "";
  const x = named(s.cancelPolicy);
  if (x && !s.checkIn) return `${x.name} policy`;
  return [s.cancelBy ? `All back until ${dayText(s.cancelBy)}` : "", s.partBy ? `${s.partPercent === 50 ? "Half" : `${s.partPercent}%`} back until ${dayText(s.partBy)}` : ""].filter(Boolean).join("\n");
}

/** The last day cancelling gets anything back, or null. */
export const lastRefundDay = (s: Terms) => s.partBy ?? s.cancelBy;
