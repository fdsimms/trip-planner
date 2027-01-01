import type { Currency } from "./types.ts";

// Exchange rates are only ever for a rough idea: the trip's total (total.ts), and whether a place in another currency is more than somebody can spend
// (spend.ts). What people owe each other never goes through one.

/** How many of each currency one US dollar is, and the day that's from. */
export interface Rates { day: string; per: Partial<Record<Currency, number>> }

export const convert = (cents: number, from: Currency, to: Currency, rates: Rates | null): number | null => {
  if (from === to) return cents;
  const [a, b] = [rates?.per[from], rates?.per[to]];
  return a && b ? (cents / a) * b : null;
};
/** Dollars and not cents, because a rate from yesterday doesn't know the cents. */
export const whole = (cents: number) => Math.round(cents / 100) * 100;
