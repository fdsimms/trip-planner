import { describe, expect, it } from "vitest";
import { dayRoute, isMapLink, placeFrom, pointOf } from "../../shared/maps.ts";

describe("a link from a maps app", () => {
  it("says the name, and the address when it has one", () => {
    const long = "https://www.google.com/maps/place/Blue+Door+Bakery/@51.1,-55.1,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d51.3609!4d-55.5759!16s";
    expect(placeFrom(long)).toEqual({ url: long, name: "Blue Door Bakery", address: "Blue Door Bakery" });
    expect(placeFrom("https://maps.apple.com/?address=12%20Main%20St,%20Gull%20Cove&q=Blue%20Door%20Bakery&ll=51.3,-55.5")).toMatchObject({ name: "Blue Door Bakery", address: "12 Main St, Gull Cove" });
    expect(placeFrom("https://www.google.com/maps/search/?api=1&query=Blue+Door+Bakery%2C+12+Main+St")).toMatchObject({ name: "Blue Door Bakery", address: "Blue Door Bakery, 12 Main St" });
    expect(placeFrom("https://www.google.fr/maps/place/Caf%C3%A9+Bleu/")).toMatchObject({ name: "Café Bleu" });
  });
  it("takes the name from the words shared with a short one, and says when there's none", () => {
    expect(placeFrom("Blue Door Bakery https://maps.app.goo.gl/AbC123")).toEqual({ url: "https://maps.app.goo.gl/AbC123", name: "Blue Door Bakery", address: "Blue Door Bakery" });
    expect(placeFrom("https://maps.app.goo.gl/AbC123")).toEqual({ url: "https://maps.app.goo.gl/AbC123", name: "", address: "" });
    // A pin is a spot, not a name.
    expect(placeFrom("https://www.google.com/maps/search/?api=1&query=51.3609,-55.5759")).toMatchObject({ name: "", address: "" });
  });
  it("isn't any other link, or something half typed", () => {
    for (const text of ["boattours.ca", "https://www.google.com/search?q=bakery", "https://evilgoogle.com/maps/place/X", "https://maps.google.com.evil.example/maps/place/X", "Blue Door Bakery", ""]) expect(placeFrom(text)).toBeNull();
    expect(["https://www.google.co.uk/maps/place/X", "https://maps.google.com.au/?q=X", "https://google.ca/maps"].every(isMapLink)).toBe(true);
    expect(isMapLink("https://goo.gl/abc")).toBe(false);
    expect(isMapLink("https://goo.gl/maps/abc")).toBe(true);
  });
  it("goes to its pin when it has one", () => {
    expect(pointOf({ place: "Blue Door Bakery", url: "https://www.google.com/maps/place/X/data=!3d51.3609!4d-55.5759" })).toBe("51.3609,-55.5759");
    expect(pointOf({ place: "Blue Door Bakery", url: "https://maps.app.goo.gl/AbC123" })).toBe("Blue Door Bakery");
    expect(pointOf({ place: "", url: "https://boattours.ca/?ll=51.3609,-55.5759" })).toBe("");
  });
});

describe("a whole day on a map", () => {
  const read = (link: string | null) => { const u = new URL(link!); return [u.searchParams.get("origin"), ...(u.searchParams.get("waypoints")?.split("|") ?? []), u.searchParams.get("destination")]; };
  it("goes from the house, through each place in order, and back", () => {
    expect(read(dayRoute("5 Main St", ["Blue Door Bakery, Gull Cove", "", "The lighthouse"], "5 Main St"))).toEqual(["5 Main St", "Blue Door Bakery, Gull Cove", "The lighthouse", "5 Main St"]);
    expect(read(dayRoute("", ["The lighthouse", "The pier"], ""))).toEqual(["The lighthouse", "The pier"]);
    // The same place twice in a row is one stop.
    expect(read(dayRoute("", ["The pier", "The pier", "The lighthouse"], ""))).toEqual(["The pier", "The lighthouse"]);
  });
  it("is only there when it shows more than one place's own map would", () => {
    expect(dayRoute("5 Main St", ["The pier"], "5 Main St")).toBeNull();
    expect(dayRoute("", ["The pier"], "")).toBeNull();
    expect(dayRoute("", ["The pier", "The pier"], "")).toBeNull();
    expect(dayRoute("5 Main St", [], "9 Hill Rd")).toBeNull();
    expect(read(dayRoute("5 Main St", ["The pier"], "9 Hill Rd"))).toEqual(["5 Main St", "The pier", "9 Hill Rd"]);
    expect(dayRoute("a", Array.from({ length: 10 }, (_, i) => `p${i}`), "z")).toBeNull();
  });
});
