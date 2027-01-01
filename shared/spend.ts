import { convert, whole, type Rates } from "./rates.ts";
import type { Share } from "./rules.ts";
import type { Currency, Max, Spend } from "./types.ts";

// The most someone can spend on a place to stay: their own part of it, for a night. They type an amount (the owner's choice, 31 December 2026, over picking
// from a few), and it's part of what they want in a place, so only they and the planners are ever sent it. Nobody else is told that a place is more than
// somebody can spend. What planners see of everyone's is in spending.ts.

export const maxOf = (spend: Spend | undefined): Max | null => (spend && typeof spend === "object" ? spend : null);
/** Whether an answer is all there. Until an amount is typed, "Up to an amount" is up to nothing. */
export const isSaid = (spend: Spend | undefined): boolean => !!spend && (typeof spend === "string" || spend.max > 0);

/** What somebody pays for a night, in what the place costs. Null while there's no price, or no dates to say how many nights it's for. */
export const perNight = (mine: Share | null): number | null => (mine?.nights ? Math.round(mine.cents / mine.nights) : null);

/** A night at a place, beside the most somebody can spend. */
export interface Beside {
  max: Max;
  /** In what the place costs. */
  night: number;
  /** In what they said it in, or null when there are no rates to say. */
  at: number | null;
  /** It went through a rate, so it's rough. */
  about: boolean;
  over: boolean;
}
/** Null when they haven't given an amount, and while nobody knows what a night costs. */
export function beside(spend: Spend | undefined, mine: Share | null, currency: Currency, rates: Rates | null): Beside | null {
  const max = maxOf(spend), night = perNight(mine);
  if (!max || night == null) return null;
  const about = currency !== max.currency, changed = convert(night, currency, max.currency, rates), at = changed == null ? null : about ? whole(changed) : changed;
  return { max, night, at, about, over: at != null && at > max.max };
}
/** Whether saying how a place does needs exchange rates. */
export const needsRate = (spend: Spend | undefined, currency: Currency): boolean => { const max = maxOf(spend); return !!max && max.currency !== currency; };

/** The most that works for everyone who has given an amount. In more than one currency it's rough, and null when there are no rates to compare them by. */
export function lowest(said: (Spend | undefined)[], to: Currency, rates: Rates | null): (Max & { about: boolean }) | null {
  const all = said.flatMap((s) => maxOf(s) ?? []), one = new Set(all.map((m) => m.currency)).size === 1;
  if (!all.length) return null;
  if (one) return { max: Math.min(...all.map((m) => m.max)), currency: all[0].currency, about: false };
  const at = all.flatMap((m) => convert(m.max, m.currency, to, rates) ?? []);
  return at.length < all.length ? null : { max: whole(Math.min(...at)), currency: to, about: true };
}
