import { expect, it } from "vitest";
import { currenciesFor, currencyIn, priceStarts } from "../../shared/countries.ts";
import { KNOWN_COUNTRIES } from "../../shared/rideApps.ts";
import { CURRENCIES } from "../../shared/types.ts";
import { foundIn } from "../src/places.ts";
import { trip } from "./helpers.ts";

it("knows what people pay with in a country", () => {
  expect([currencyIn("PT"), currencyIn("JP"), currencyIn("GB"), currencyIn("PR")]).toEqual(["EUR", "JPY", "GBP", "USD"]);
  // Never guessed: one that uses something the app doesn't have starts in what the trip uses.
  expect([currencyIn("AR"), currencyIn(null), currencyIn("")]).toEqual([null, null, null]);
  // Every currency the app has is used somewhere.
  const used = new Set([...Array(26 * 26).keys()].map((n) => currencyIn(String.fromCharCode(65 + Math.floor(n / 26), 65 + (n % 26)))));
  expect(CURRENCIES.filter((c) => !used.has(c))).toEqual([]);
  expect(KNOWN_COUNTRIES.length).toBeGreaterThan(0);
});

it("starts a price in what's used where the place is, and says why", async () => {
  const t = await trip(), v = await t.view(t.robin);
  const place = { checkIn: null, what: "hotel" as const };
  expect(priceStarts({ ...v, timeZone: "" }, place)).toEqual({ currency: "CAD", why: "" });
  expect(priceStarts(v, { ...place, country: "PT" })).toEqual({ currency: "EUR", why: "The hotel is in Portugal, so this starts in euros." });
  expect(priceStarts(v, { ...place, country: "GB", what: "place" }).why).toMatch(/^The place is in the United Kingdom, so this starts in /);
  // With nothing picked on the map, it goes by where the trip is that night.
  const abroad = { ...v, timeZone: "Europe/Lisbon", timeChanges: [{ from: "2027-07-14", zone: "Europe/London" }] };
  expect(priceStarts(abroad, place)).toEqual({ currency: "EUR", why: "The trip is in Portugal then, so this starts in euros." });
  expect(priceStarts(abroad, { ...place, checkIn: "2027-07-15" }).currency).toBe("GBP");
  expect(priceStarts({ ...v, timeZone: "America/Argentina/Buenos_Aires" }, place).why).toBe("");
});

it("offers it without it being added to the trip", async () => {
  const t = await trip(), v = await t.view(t.robin);
  expect(currenciesFor(v, "EUR", "EUR")).toEqual([...currenciesFor(v), "EUR"]);
  expect(currenciesFor(v, "CAD")).toEqual(currenciesFor(v));
});

it("gets the country from the map", () => {
  const at = { place_id: "p", name: "Hotel Ribeira", result_type: "amenity", address_line1: "Hotel Ribeira", address_line2: "12 Rua da Praia, Porto", formatted: "Hotel Ribeira, 12 Rua da Praia, Porto", city: "Porto", lat: 41.14, lon: -8.61 };
  expect(foundIn({ results: [{ ...at, country_code: "pt" }] })[0].country).toBe("PT");
  expect(foundIn({ results: [at, { ...at, country_code: "Portugal" }] }).map((f) => f.country)).toEqual([undefined, undefined]);
});
