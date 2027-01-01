import { HttpError } from "./errors.ts";
import { type Body, oneOf, text, whole } from "./check.ts";
import type { DB } from "./db.ts";
import type { Me, PersonRow } from "./trips.ts";
import { answeringFor, theyAnswered } from "./answering.ts";
import { stopsOf } from "./stops.ts";
import { amountProblem } from "../../shared/costs.ts";
import { onlyDifferent } from "../../shared/wants.ts";
import { CURRENCIES, type Spend, type Stop, type StopWants, type Wants } from "../../shared/types.ts";

// What someone wants in a place to stay, and can spend on one. It's one answer, kept together in people.wants, with what's different at each stop
// (shared/wants.ts). Who's sent it is `tripView`'s to decide: that person and the planners.

export const wantsOf = (p: Pick<PersonRow, "wants">): Wants | null => (p.wants ? (JSON.parse(p.wants) as Wants) : null);

const WANTED = {
  around: (v: unknown) => oneOf(v, ["nature", "town", "either"], "What's around it"),
  neighbors: (v: unknown) => oneOf(v, ["far", "fine"], "The neighbors"),
  stairs: (v: unknown) => oneOf(v, ["few", "fine"], "The stairs"),
  shower: (v: unknown) => oneOf(v, ["own", "fine"], "The shower"),
  spend: (v: unknown): Spend => {
    if (!v || typeof v !== "object") return oneOf<"any" | "private">(v, ["any", "private"], "What you can spend");
    const b = v as Body, max = whole(b.max, "The most you can spend", 100_000_000);
    if (!max) throw new HttpError(400, "Type the most you can spend for a night, like 120.");
    const currency = oneOf(b.currency, CURRENCIES, "The currency"), parts = amountProblem(max, currency);
    if (parts) throw new HttpError(400, parts);
    return { max, currency };
  },
};
/** What's different at each stop there is, and only what's different. */
function wantsAtStops(sent: unknown, everywhere: Wants, stops: Stop[]): NonNullable<Wants["at"]> {
  const all = (sent && typeof sent === "object" ? sent : {}) as Record<string, Body | undefined>;
  return Object.fromEntries(stops.flatMap(({ id }) => {
    const w = all[id];
    if (!w || typeof w !== "object") return [];
    const said: StopWants = {};
    if (w.around != null) said.around = WANTED.around(w.around);
    if (w.neighbors != null) said.neighbors = WANTED.neighbors(w.neighbors);
    if (w.stairs != null) said.stairs = WANTED.stairs(w.stairs);
    if (w.shower != null) said.shower = WANTED.shower(w.shower);
    if (w.spend != null) said.spend = WANTED.spend(w.spend);
    const there = onlyDifferent(everywhere, said);
    return Object.keys(there).length ? [[id, there]] : [];
  }));
}

/** All of it at once. */
export function setWants(db: DB, on: Me, p: PersonRow, w: Body) {
  const wants: Wants = {
    around: WANTED.around(w.around), neighbors: WANTED.neighbors(w.neighbors), stairs: WANTED.stairs(w.stairs), shower: WANTED.shower(w.shower),
    more: text(w.more, "What else you want", 400),
  };
  const whose = answeringFor(db, on, { person: p.id });
  // A page from before there were these sends nothing about stops or money, so what was said about those stays, unless a planner said it and now they're saying it themselves.
  const before = p.wants && (whose.by || !p.wants_by) ? wantsOf(p) : null;
  if (w.spend != null) wants.spend = WANTED.spend(w.spend);
  else if (before?.spend) { wants.spend = before.spend; if (before.spendBy) wants.spendBy = before.spendBy; }
  const at = wantsAtStops("at" in w ? w.at : before?.at, wants, stopsOf(db, on.trip.id));
  if (Object.keys(at).length) wants.at = at;
  if (!db.prepare("UPDATE people SET wants = ?, wants_by = ? WHERE id = ? AND (? IS NULL OR wants IS NULL OR wants_by IS NOT NULL)").run(JSON.stringify(wants), whose.by, p.id, whose.by).changes) throw theyAnswered(whose);
}

/**
 * Only what they can spend, for somebody who said the rest before that was asked (the owner's choice, 31 December 2026, over leaving it until they change
 * something). A planner can say it for them while they haven't, and then it's the one part of it that isn't their own (`spendBy`).
 */
export function setSpend(db: DB, on: Me, p: PersonRow, sent: unknown) {
  const spend = WANTED.spend(sent), whose = answeringFor(db, on, { person: p.id });
  const now = db.prepare("SELECT wants, wants_by FROM people WHERE id = ?").get(p.id) as Pick<PersonRow, "wants" | "wants_by">, wants = wantsOf(now);
  if (!wants || (now.wants_by && !whose.by)) throw new HttpError(409, whose.by ? `Say what ${p.name} wants in a place to stay first.` : "Say what you want in a place to stay first.");
  if (whose.by && !now.wants_by && wants.spend && !wants.spendBy) throw theyAnswered(whose);
  const { spendBy: _was, ...rest } = wants, next: Wants = { ...rest, spend, ...(whose.by && !now.wants_by ? { spendBy: whose.by } : {}) };
  // What's the same as everywhere now isn't different there anymore.
  const at = wantsAtStops(rest.at, next, stopsOf(db, on.trip.id));
  if (Object.keys(at).length) next.at = at; else delete next.at;
  db.prepare("UPDATE people SET wants = ? WHERE id = ?").run(JSON.stringify(next), p.id);
}
