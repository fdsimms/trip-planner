import { endsAfter, isTaxi, isTravel } from "./flights.ts";
import { isSkipped } from "./rules.ts";
import { goneBefore } from "./leaving.ts";
import { TO_IT } from "./taxis.ts";
import type { Item, Job, Leave, StayFacts, Way } from "./types.ts";

// A day in time order, with checking out, arriving, landing and someone's own way there or home among the things on the plan.
type Times = Pick<StayFacts, "checkInFrom" | "checkOutBy"> & Partial<Pick<StayFacts, "title" | "address">>;
type Own = { way: Way; at: string | null };
export type Entry<I, S, W = Own> = ({ kind: "item"; item: I } | { kind: "more"; item: I } | { kind: "land"; item: I } | { kind: "leave"; leave: Leave } | { kind: "job"; job: Job } | { kind: "way"; own: W } | { kind: "out"; stay: S } | { kind: "in"; stay: S }) & { done: boolean; next: boolean };

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** `items` come timed first, in order (server/src/trips.ts). `now` is "14:05" on today, and null on any other day. `ways` are what they've said under Travel, `leaving` is when they have to leave for what's on it, and `jobs` what they have to do that day. */
export function timeline<I extends Pick<Item, "kind" | "at" | "until" | "driveMinutes" | "status"> & Partial<Pick<Item, "daysLater" | "lastDay" | "to" | "place">>, S extends Times, W extends Own = Own>(items: I[], out: S | undefined, into: S | undefined, now: string | null, landing: I[] = [], continuing: I[] = [], ways: W[] = [], leaving: Leave[] = [], jobs: Job[] = []): Entry<I, S, W>[] {
  type E = Entry<I, S, W>;
  const rows: E[] = items.map((item) => ({ kind: "item", item, done: false, next: false }));
  const startOf = (e: E) => (e.kind === "item" ? e.item.at : e.kind === "more" ? null : e.kind === "land" ? e.item.until : e.kind === "way" ? e.own.at : e.kind === "leave" ? e.leave.at : e.kind === "job" ? e.job.at : e.kind === "out" ? goneBefore(leaving, e.stay.checkOutBy) ?? e.stay.checkOutBy : e.stay.checkInFrom) || null;
  /** Where a time goes: before the first thing that's later, or the first on the plan with no time, which are all last. Checking out goes before what's at the same time. */
  const placeOf = (e: E, untimed: number) => {
    const at = startOf(e);
    if (!at) return untimed;
    const n = rows.findIndex((r) => { const t = startOf(r); return t ? t > at || (t === at && e.kind === "out") : r.kind === "item"; });
    return n < 0 ? rows.length : n;
  };
  const add = (e: E, n: number) => void rows.splice(n, 0, e);
  const on = (r: E, is: (kind: Item["kind"]) => boolean) => r.kind === "item" && !isSkipped(r.item) && is(r.item.kind);
  const rides = (r: E) => on(r, isTravel), drives = (r: E) => on(r, (k) => k === "drive"), taxis = (r: E) => on(r, isTaxi);
  // A taxi says where it goes. The one that gets them to a flight is the last to come before it.
  const goesIn = (r: E) => taxis(r) && !!into && r.kind === "item" && [[r.item.to, into.title], [r.item.place, into.address]].some(([a, b]) => !!a && a === b);
  const goesTo = (n: number) => { const at = n > 0 && startOf(rows[n]!); return at ? rows.findLastIndex((r, k) => k < n && taxis(r) && !!startOf(r) && minutes(startOf(r)!) >= minutes(at) - TO_IT) : -1; };
  for (const item of landing) { const e: E = { kind: "land", item, done: false, next: false }; add(e, placeOf(e, 0)); }
  for (const leave of leaving) {
    const e: E = { kind: "leave", leave, done: false, next: false }, ride = rows.findIndex((r) => r.kind === "item" && (r.item as Partial<Pick<Item, "id">>).id === leave.itemId), n = placeOf(e, 0);
    // The clock can be ahead where they're leaving from, and it's still before what they're leaving for.
    add(e, ride < 0 ? n : Math.min(n, ride));
  }
  for (const own of ways) { const e: E = { kind: "way", own, done: false, next: false }; add(e, placeOf(e, own.way === "there" ? 0 : rows.length)); }
  // One with no time can be done whenever that day, so it's last.
  for (const job of jobs) { const e: E = { kind: "job", job, done: false, next: false }; add(e, placeOf(e, rows.length)); }
  // The times on a place are the latest to be out by and the earliest to come in. So checking out is still before what takes them away, and arriving is after
  // what gets them there. Where they're moving, that's a drive too: the last one is taken to leave the old place, and the first to be on the way to the new one.
  if (out) {
    const e: E = { kind: "out", stay: out, done: false, next: false };
    const away = [rows.findIndex(rides), rows.findIndex((r) => r.kind === "way" && r.own.way === "home"), rows.findIndex((r) => r.kind === "leave" && !!r.leave.stayId), into ? rows.findLastIndex(drives) : -1, goesTo(rows.findIndex(rides)), rows.findIndex(rides) < 0 ? rows.findIndex(goesIn) : -1].filter((n) => n >= 0);
    add(e, Math.min(placeOf(e, 0), ...away));
  }
  if (into) {
    const e: E = { kind: "in", stay: into, done: false, next: false };
    const there = [rows.findLastIndex((r) => r.kind === "out" || r.kind === "land" || (r.kind === "way" && r.own.way === "there")), rows.findIndex(rides), out ? rows.findIndex(drives) : -1, rows.findIndex(goesIn)];
    add(e, Math.max(placeOf(e, rows.length), ...there.map((n) => n + 1)));
  }
  // What's still going from an earlier day comes first. It has no time of its own today.
  rows.unshift(...continuing.map((item): E => ({ kind: "more", item, done: false, next: false })));
  if (now === null) return rows;
  const time = minutes(now);
  for (const e of rows) {
    // A job is done once somebody says so, whatever the time is.
    if (e.kind === "job") { e.done = e.job.done; continue; }
    const at = startOf(e);
    // Arriving is "any time after", so it never passes. Something with no end is taken to last an hour, or its drive.
    if (!at || e.kind === "in") continue;
    const end = e.kind !== "item" ? minutes(at) : e.item.lastDay ? 24 * 60 : !e.item.until ? minutes(at) + (e.item.driveMinutes || 60) : !endsAfter(e.item) && e.item.until > at ? minutes(e.item.until) : 24 * 60;
    e.done = end <= time;
  }
  const next = rows.find((e) => { const at = startOf(e); return !!at && minutes(at) > time && !(e.kind === "item" && isSkipped(e.item)) && !(e.kind === "job" && e.done); });
  if (next) next.next = true;
  return rows;
}
