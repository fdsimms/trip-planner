import { zoneOn } from "./dates.ts";
import { countryOf } from "./rideApps.ts";
import { likelyCurrency, offeredCurrencies } from "./costs.ts";
import { CURRENCY_NAMES, type Currency, type TripView } from "./types.ts";

// What people pay with where a place is, so its price starts in that and nobody has to add the currency to the trip first (the owner's choice, 31 December
// 2026). It's only where the form starts: a site can ask for another one, and whoever types the price sees which it is.

/** By country. One that isn't here uses something the app doesn't have. The euro's are from the EU's own list, with Bulgaria, which joined in January 2026. */
const USED_IN: Partial<Record<Currency, string>> = {
  CAD: "CA", USD: "US PR VI GU AS MP EC SV", MXN: "MX", THB: "TH", EUR: "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK AD MC SM VA ME XK GF GP MQ RE YT PM MF BL AX", GBP: "GB IM JE GG", JPY: "JP", AED: "AE",
  AUD: "AU KI NR TV", BRL: "BR", CHF: "CH LI", COP: "CO", CRC: "CR", CZK: "CZ", DKK: "DK GL FO", HKD: "HK", HUF: "HU", IDR: "ID", INR: "IN", ISK: "IS", KRW: "KR", MAD: "MA EH", MYR: "MY", NOK: "NO SJ", NZD: "NZ CK NU TK",
  PEN: "PE", PHP: "PH", PLN: "PL", SEK: "SE", SGD: "SG", TRY: "TR", TWD: "TW", VND: "VN", ZAR: "ZA",
};
const OF = new Map(Object.entries(USED_IN).flatMap(([c, all]) => all.split(" ").map((code) => [code, c as Currency] as const)));
export const currencyIn = (country: string | null | undefined): Currency | null => (country && OF.get(country)) || null;
const THE = ["AE", "GB", "NL", "PH", "US"];
const nameOf = (country: string) => `${THE.includes(country) ? "the " : ""}${new Intl.DisplayNames("en-US", { type: "region" }).of(country) ?? country}`;

/**
 * What a place's price starts in, and why, for the hint under it ("" when it's only what the trip already uses). The country is the one the map gave when the
 * place was picked, or the one whose clocks it goes by, or the trip does on its first night. `id` is for a place that's already on the trip.
 */
export function priceStarts(trip: Parameters<typeof offeredCurrencies>[0] & Pick<TripView, "zones" | "timeZone" | "timeChanges" | "startsOn">, place: { id?: string; country?: string; checkIn: string | null; what: "hotel" | "place" }): { currency: Currency; why: string } {
  const day = place.checkIn || trip.startsOn, its = place.country ?? countryOf(place.id ? trip.zones?.[place.id] : null), country = its ?? (day ? countryOf(zoneOn(trip, day)) : null), currency = currencyIn(country);
  if (!currency) return { currency: likelyCurrency(trip), why: "" };
  return { currency, why: `The ${its ? place.what : "trip"} is in ${nameOf(country!)}${its ? "" : " then"}, so this starts in ${currency === "EUR" ? "euros" : CURRENCY_NAMES[currency]}.` };
}
/** What a price can be in: what the trip uses, with the one that's used where the place is. */
export const currenciesFor = (trip: Parameters<typeof offeredCurrencies>[0], ...more: Currency[]): Currency[] => { const offered = offeredCurrencies(trip); return [...offered, ...new Set(more.filter((c) => !offered.includes(c)))]; };
