import { describe, expect, it } from "vitest";
import { momentIn, zoneOn } from "../../shared/dates.ts";
import { trip } from "./helpers.ts";

const made = async () => {
  const t = await trip();
  await t.robin.ok("PATCH", t.T, { timeZone: "Europe/Lisbon", timeChanges: [{ from: "2027-07-14", zone: "Europe/Madrid" }] });
  const add = (body: object) => t.robin.ok("POST", `${t.T}/items`, body);
  const of = async (title: string, who = t.pat) => (await (await who.raw("GET", `${t.T}/calendar.ics`)).text()).replaceAll("\r\n ", "").split("BEGIN:VEVENT").find((e) => e.includes(`SUMMARY:${title}`)) ?? "";
  return { ...t, add, of };
};

describe("the moment it is somewhere", () => {
  it("follows the clocks changing", () => {
    expect(momentIn("Europe/Lisbon", "2027-07-11", "19:00").toISOString()).toBe("2027-07-11T18:00:00.000Z");
    expect(momentIn("Europe/Lisbon", "2027-01-11", "19:00").toISOString()).toBe("2027-01-11T19:00:00.000Z");
    expect(momentIn("America/St_Johns", "2027-03-14", "03:30").toISOString()).toBe("2027-03-14T06:00:00.000Z");
    expect(momentIn("Asia/Tokyo", "2027-07-11", "00:15").toISOString()).toBe("2027-07-10T15:15:00.000Z");
  });
  it("is in the new zone from the day the trip changes, and in none when nobody has said", () => {
    const t = { timeZone: "Asia/Tokyo", timeChanges: [{ from: "2027-07-14", zone: "Asia/Bangkok" }] };
    expect([zoneOn(t, "2027-07-13"), zoneOn(t, "2027-07-14"), zoneOn(t, "2027-07-20"), zoneOn({ timeZone: "" }, "2027-07-14")]).toEqual(["Asia/Tokyo", "Asia/Bangkok", "Asia/Bangkok", ""]);
  });
});

describe("the calendar file, once the trip's time zone is known", () => {
  it("puts dinner at the moment it is there, and says so in words", async () => {
    const t = await made();
    await t.add({ title: "Dinner", day: "2027-07-11", at: "19:00", until: "21:00" });
    const e = await t.of("Dinner");
    expect(e).toContain("DTSTART:20270711T180000Z\r\nDTEND:20270711T200000Z");
    expect(e).toContain("DESCRIPTION:7:00 PM\\, Lisbon time");
  });
  it("leaves getting there on the phone's own clock, and dinner that night on the trip's", async () => {
    const t = await made();
    await t.add({ title: "Flight out", kind: "flight", day: "2027-07-10", at: "08:00", until: "20:00" });
    await t.add({ title: "Late supper", day: "2027-07-10", at: "22:00" });
    expect(await t.of("Flight out")).toContain("DTSTART:20270710T080000\r\nDTEND:20270710T200000\r\n");
    expect(await t.of("Late supper")).toContain("DTSTART:20270710T210000Z\r\nDURATION:PT1H");
  });
  it("gives a flight between two zones its real length", async () => {
    const t = await made();
    await t.add({ title: "Breakfast", day: "2027-07-14", at: "08:00" });
    await t.add({ title: "Flight to Madrid", kind: "flight", day: "2027-07-14", at: "11:00", until: "13:20" });
    await t.add({ title: "Tapas", day: "2027-07-14", at: "20:00" });
    expect(await t.of("Breakfast")).toContain("DTSTART:20270714T070000Z");
    const e = await t.of("Flight to Madrid");
    expect(e).toContain("DTSTART:20270714T100000Z\r\nDTEND:20270714T112000Z");
    expect(e).toContain("Lands at 1:20 PM");
    expect(await t.of("Tapas")).toContain("DTSTART:20270714T180000Z");
  });
  it("says when the flight home lands, though nobody has said the zone there", async () => {
    const t = await made();
    await t.add({ title: "Flight home", kind: "flight", day: "2027-07-17", at: "13:00", until: "16:00" });
    await t.add({ title: "Red-eye home", kind: "flight", day: "2027-07-17", at: "23:00", until: "01:30", daysLater: 1 });
    expect(await t.of("Flight home")).toContain("DTSTART:20270717T110000Z\r\nDTEND:20270717T140000Z");
    expect(await t.of("Flight home")).toContain("Lands at 4:00 PM");
    expect(await t.of("Red-eye home")).toContain("Lands Sunday\\, July 18 at 1:30 AM");
  });
});
