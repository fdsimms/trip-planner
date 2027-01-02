import { currencyIn } from "../../shared/countries.ts";
import type { Currency } from "../../shared/types.ts";

/** What they pay with at home, from the region their phone is set to, which stays the same while they travel (a time zone wouldn't). Null when it doesn't say. */
export function phoneCurrency(): Currency | null {
  try { return currencyIn(new Intl.Locale(navigator.language).region); } catch { return null; }
}
