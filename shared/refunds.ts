import { addDays, dayText } from "./dates.ts";
import type { StayFacts } from "./types.ts";
import type { Row } from "./facts.ts";

// Whether a place can be cancelled, and by when. The named policies are Airbnb's and Vrbo's standard ones for short stays;
// their days are counted back from the first night. Every screen, the server and Claude's tools ask here.

export type Site = "Airbnb" | "Vrbo";
interface Policy {
  site: Site;
  name: string;
  /** Days before the first night: all of it back, then half of it back. */
  full: number;
  half?: number;
  /** What still comes back once those have passed. */
  after: keyof typeof AFTER;
}
/** Worded for a row on the place's page. */
const AFTER = { nothing: "None", allButOne: "All but the first night", halfButOne: "Half, except the first night" };
const POLICIES = {
  "airbnb-flexible": { site: "Airbnb", name: "Flexible", full: 1, after: "allButOne" },
  "airbnb-moderate": { site: "Airbnb", name: "Moderate", full: 5, after: "halfButOne" },
  "airbnb-limited": { site: "Airbnb", name: "Limited", full: 14, half: 7, after: "nothing" },
  "airbnb-firm": { site: "Airbnb", name: "Firm", full: 30, half: 7, after: "nothing" },
  "vrbo-relaxed": { site: "Vrbo", name: "Relaxed", full: 14, half: 7, after: "nothing" },
  "vrbo-moderate": { site: "Vrbo", name: "Moderate", full: 30, half: 14, after: "nothing" },
  "vrbo-firm": { site: "Vrbo", name: "Firm", full: 60, half: 30, after: "nothing" },
  "vrbo-strict": { site: "Vrbo", name: "Strict", full: 60, after: "nothing" },
} satisfies Record<string, Policy>;

type Named = keyof typeof POLICIES;
/** "" is nobody knows, "custom" is dates typed in, "none" is nothing back. */
export const CANCEL_POLICIES = ["", "custom", "none", ...(Object.keys(POLICIES) as Named[])] as const;
export type CancelPolicy = (typeof CANCEL_POLICIES)[number];

export const named = (p: CancelPolicy): Policy | null => (p in POLICIES ? POLICIES[p as Named] : null);
export const policySite = (p: CancelPolicy): Site | null => named(p)?.site ?? null;
/** The policies to offer for a place booked on `on` (bookedOn, shared/parts.ts). */
export const policiesFor = (on: string): CancelPolicy[] => (Object.keys(POLICIES) as Named[]).filter((k) => POLICIES[k].site.toLowerCase() === on.trim().toLowerCase().replace(/\.com$/, ""));
export const policyName = (p: CancelPolicy) => named(p)?.name ?? (p === "none" ? "No refund" : p === "custom" ? "Something else" : "Don't know");
export const policyText = (p: CancelPolicy) => {
  const x = named(p);
  if (!x) return p === "none" ? "Nothing back once it's booked" : p === "custom" ? "Type the dates yourself" : "";
  const days = (n: number) => (n === 1 ? "a day" : `${n} days`);
  return `Full refund until ${days(x.full)} before${x.half ? `, then half until ${days(x.half)}` : ""}`;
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
const partOf = (percent: number | null) => (percent === 50 ? "Half" : `${percent}%`);

/** What a person is told: the days there still are, and what comes back after them. */
export function refundRows(s: Terms, today: string): Row[] {
  if (s.cancelPolicy === "none") return [{ label: "Refund", value: "None", is: "off" }];
  if (!termsKnown(s)) return [{ label: "Refund", value: "", is: "unknown" }];
  const x = named(s.cancelPolicy), open = (day: string | null): day is string => !!day && day >= today, before = (days: number) => `${days === 1 ? "A day" : `${days} days`} before the first night`;
  const rows: Row[] = [
    ...(x && !s.checkIn ? [{ label: "Full refund until", value: before(x.full) }, ...(x.half ? [{ label: "Half back until", value: before(x.half) }] : [])] : []),
    ...(open(s.cancelBy) ? [{ label: "Full refund until", value: dayText(s.cancelBy) }] : []),
    ...(open(s.partBy) ? [{ label: `${partOf(s.partPercent)} back until`, value: dayText(s.partBy) }] : []),
  ];
  const after = x && AFTER[x.after];
  if (!rows.length) return [{ label: "Refund", value: !x || x.after === "nothing" ? "None now" : after! }];
  return [...rows, ...(after ? [{ label: "Refund after that", value: after }, { label: "Fees", value: "May not come back" }] : [])];
}

/** Whether cancelling would still get anything back. While nobody knows, it might. */
export function comesBack(s: Terms, today: string): boolean {
  const x = named(s.cancelPolicy), last = lastRefundDay(s);
  if (s.cancelPolicy === "none") return false;
  return !last || last >= today || (!!x && x.after !== "nothing");
}

/** A few words, for a table or a list. "" when nobody knows. */
export function refundShort(s: Terms): string {
  if (s.cancelPolicy === "none") return "No refund";
  if (!termsKnown(s)) return "";
  const x = named(s.cancelPolicy);
  if (x && !s.checkIn) return `${x.name} policy`;
  return [s.cancelBy ? `Full refund until ${dayText(s.cancelBy)}` : "", s.partBy ? `${partOf(s.partPercent)} back until ${dayText(s.partBy)}` : ""].filter(Boolean).join("\n");
}

/** The last day cancelling gets anything back, or null. */
export const lastRefundDay = (s: Terms) => s.partBy ?? s.cancelBy;
