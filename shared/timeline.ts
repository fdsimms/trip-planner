import { endsAfter } from "./flights.ts";
import { isSkipped } from "./rules.ts";
import type { Item, StayFacts } from "./types.ts";

// A day in time order, with checking out, arriving and landing among the things on the plan.
type Times = Pick<StayFacts, "checkInFrom" | "checkOutBy">;
export type Entry<I, S> = ({ kind: "item"; item: I } | { kind: "more"; item: I } | { kind: "land"; item: I } | { kind: "out"; stay: S } | { kind: "in"; stay: S }) & { done: boolean; next: boolean };

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** `items` come timed first, in order (server/src/trips.ts). `now` is "14:05" on today, and null on any other day. */
export function timeline<I extends Pick<Item, "kind" | "at" | "until" | "driveMinutes" | "status"> & Partial<Pick<Item, "daysLater" | "lastDay">>, S extends Times>(items: I[], out: S | undefined, into: S | undefined, now: string | null, landing: I[] = [], continuing: I[] = []): Entry<I, S>[] {
  const rows: Entry<I, S>[] = items.map((item) => ({ kind: "item", item, done: false, next: false }));
  const startOf = (e: Entry<I, S>) => (e.kind === "item" ? e.item.at : e.kind === "more" ? null : e.kind === "land" ? e.item.until : e.kind === "out" ? e.stay.checkOutBy : e.stay.checkInFrom) || null;
  const place = (e: Entry<I, S>, untimed: number) => {
    const at = startOf(e);
    const after = at ? rows.findIndex((r) => { const t = startOf(r); return !t || t > at; }) : untimed;
    rows.splice(after < 0 ? rows.length : after, 0, e);
  };
  for (const item of landing) place({ kind: "land", item, done: false, next: false }, 0);
  if (out) place({ kind: "out", stay: out, done: false, next: false }, 0);
  if (into) place({ kind: "in", stay: into, done: false, next: false }, rows.length);
  // What's still going from an earlier day comes first. It has no time of its own today.
  rows.unshift(...continuing.map((item): Entry<I, S> => ({ kind: "more", item, done: false, next: false })));
  if (now === null) return rows;
  const time = minutes(now);
  for (const e of rows) {
    const at = startOf(e);
    // Arriving is "any time after", so it never passes. Something with no end is taken to last an hour, or its drive.
    if (!at || e.kind === "in") continue;
    const end = e.kind !== "item" ? minutes(at) : e.item.lastDay ? 24 * 60 : !e.item.until ? minutes(at) + (e.item.driveMinutes || 60) : !endsAfter(e.item) && e.item.until > at ? minutes(e.item.until) : 24 * 60;
    e.done = end <= time;
  }
  const next = rows.find((e) => { const at = startOf(e); return !!at && minutes(at) > time && !(e.kind === "item" && isSkipped(e.item)); });
  if (next) next.next = true;
  return rows;
}
