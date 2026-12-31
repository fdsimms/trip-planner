import { describe, expect, it } from "vitest";
import { appNamed, appsIn, countryOf, KNOWN_COUNTRIES, openLink, phoneOf, RIDE_APPS } from "../../shared/rideApps.ts";
import { countriesOn, ridesToPick } from "../../shared/taxis.ts";
import type { LocalTaxi, Stay } from "../../shared/types.ts";

const names = (zone: string) => appsIn(countryOf(zone))?.apps.map((a) => a.name);
const cove: LocalTaxi = { id: "cove", name: "Cove Taxi", phone: "902-555-0142", url: "", note: "", addedBy: "noor" };

describe("which apps people use where", () => {
  it("goes by the time zone, old names included", () => {
    expect(names("America/Halifax")).toEqual(["Uber", "Lyft"]);
    expect(names("Asia/Bangkok")).toEqual(["Grab", "Bolt"]);
    expect(names("Asia/Ho_Chi_Minh")).toEqual(names("Asia/Saigon"));
    expect(names("Asia/Kolkata")).toEqual(names("Asia/Calcutta"));
  });
  it("doesn't guess where it isn't known", () => {
    expect(names("Atlantic/Reykjavik")).toBeUndefined();
    expect(countryOf("")).toBeNull();
    expect(appsIn("ZZ")).toBeNull();
  });
  it("says when Uber isn't there only where that's known", () => {
    expect(appsIn("TH")).toMatchObject({ country: "Thailand", missing: "Uber" });
    expect(appsIn("CA")!.missing).toBeNull();
    // No Uber, and nobody has checked whether that's so.
    expect(appsIn("LV")).toMatchObject({ missing: null });
    for (const c of KNOWN_COUNTRIES) { const there = appsIn(c)!; expect([c, !!there.missing && there.apps.some((a) => a.id === "uber")]).toEqual([c, false]); }
  });
  it("has a time zone for every country, and no time zone in two", () => {
    const zones = KNOWN_COUNTRIES.map((c) => new Intl.DisplayNames("en", { type: "region" }).of(c));
    expect(zones.every(Boolean)).toBe(true);
    const seen = new Set(Intl.supportedValuesOf("timeZone").map((z) => countryOf(z)).filter((c) => !!c));
    expect(KNOWN_COUNTRIES.filter((c) => !seen.has(c))).toEqual([]);
  });
  it("says how far ahead each takes a booking, where its site does", () => {
    expect(appsIn("CA")!.apps[0]!.ahead).toBe(90);
    expect(appsIn("DO")!.apps.map((a) => a.ahead)).toEqual([30, undefined]);
  });
});

describe("opening an app", () => {
  const drop = { lat: 45.1, lng: -61.2, name: "12 Harbor Road, Gull Cove" };
  it("tells Uber where they're going, and nothing else", () => {
    const url = new URL(openLink(RIDE_APPS.uber, drop, "ios"));
    expect(url.origin + url.pathname).toBe("https://m.uber.com/ul/");
    expect(Object.fromEntries(url.searchParams)).toEqual({ action: "setPickup", pickup: "my_location", "dropoff[latitude]": "45.1", "dropoff[longitude]": "-61.2", "dropoff[nickname]": drop.name, "dropoff[formatted_address]": drop.name });
    expect(openLink(RIDE_APPS.uber, null, null)).toBe("https://m.uber.com/ul/?action=setPickup&pickup=my_location");
  });
  it("opens the others where they can be opened or got", () => {
    expect(openLink(RIDE_APPS.lyft, drop, "ios")).toBe("https://apps.apple.com/app/id529379082");
    expect(openLink(RIDE_APPS.grab, drop, "android")).toBe("https://play.google.com/store/apps/details?id=com.grabtaxi.passenger");
    expect(openLink(RIDE_APPS.bolt, drop, null)).toMatch(/^https:\/\/bolt\.eu\//);
    for (const a of Object.values(RIDE_APPS)) expect(new URL(a.site).protocol).toBe("https:");
  });
  it("knows an app however it's typed, and a phone from a computer", () => {
    expect([appNamed("uber")?.id, appNamed("Free Now")?.id, appNamed("Cove Taxi")]).toEqual(["uber", "freenow", undefined]);
    expect(phoneOf("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)", 5)).toBe("ios");
    expect(phoneOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("ios");
    expect(phoneOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBeNull();
    expect(phoneOf("Mozilla/5.0 (Linux; Android 16)", 5)).toBe("android");
  });
});

describe("which ones are offered for a ride", () => {
  it("puts that country's first, then the group's own, then a taxi", () => {
    expect(ridesToPick("Asia/Bangkok", [cove]).names).toEqual(["Grab", "Bolt", "Cove Taxi", "Taxi"]);
    expect(ridesToPick("Atlantic/Reykjavik", []).names).toEqual(["Taxi"]);
    expect(ridesToPick(null, undefined)).toEqual({ names: ["Uber", "Taxi"], there: null });
  });
});

describe("the countries on a trip", () => {
  const stay = (id: string, more: Partial<Stay> = {}) => ({ id, title: id, town: "", booked: true, shown: true, ...more }) as Stay;
  const on = (stays: Stay[], zones: Record<string, string>, timeZone = "") => countriesOn({ stays, zones, timeZone, timeChanges: [] }).map((c) => c.there?.country ?? c.near ?? "?");
  it("has each once, by where they're staying", () => {
    expect(on([stay("a"), stay("b"), stay("c")], { a: "Asia/Bangkok", b: "Asia/Bangkok", c: "Asia/Ho_Chi_Minh" }, "Asia/Bangkok")).toEqual(["Thailand", "Vietnam"]);
  });
  it("names the place where there's no list", () => {
    expect(on([stay("hut", { town: "Vik" }), stay("a")], { hut: "Atlantic/Reykjavik", a: "America/Halifax" })).toEqual(["Vik", "Canada"]);
  });
  it("goes by the trip's time zone before anything is booked, and says when nothing is known", () => {
    expect(on([stay("a", { booked: false })], { a: "Asia/Bangkok" }, "America/Toronto")).toEqual(["Canada"]);
    expect(on([], {})).toEqual(["?"]);
    // Only a place that everyone can see says where the trip is.
    expect(on([stay("a", { shown: false })], { a: "Asia/Bangkok" }, "America/Toronto")).toEqual(["Canada"]);
  });
});
