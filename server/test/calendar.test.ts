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
  it("has their own jobs on the trip's days, until they're done", async () => {
    const t = await made(), add = (body: object) => t.robin.ok("POST", `${t.T}/jobs`, { who: t.ids.pat, ...body });
    await add({ title: "Get the keys", day: "2027-07-10", at: "15:00", note: "At the office" });
    await add({ title: "Ask about parking", day: "2027-06-01" });
    const { jobs } = await add({ title: "Return the bikes", day: "2027-07-12" });
    const keys = await t.of("Your job: Get the keys");
    for (const line of ["DTSTART:20270710T140000Z", "DURATION:PT1H", "At the office"]) expect(keys).toContain(line);
    expect(await t.of("Your job: Return the bikes")).toContain("DTSTART;VALUE=DATE:20270712");
    expect([await t.of("Your job: Ask about parking"), await t.of("Your job: Get the keys", t.lee)]).toEqual(["", ""]);
    await t.pat.ok("PUT", `${t.T}/jobs/${jobs[2].id}/done`, { done: true });
    expect(await t.of("Your job: Return the bikes")).toBe("");
  });
  it("has a ride for whoever is in it, and says what it is once", async () => {
    const t = await made();
    await t.add({ kind: "taxi", airline: "Bolt", to: "the ferry dock", place: "3 Wharf Street", day: "2027-07-11", at: "09:00", who: [t.ids.pat] });
    const e = await t.of("Bolt to the ferry dock");
    expect(e).toContain("LOCATION:3 Wharf Street");
    expect(e).toContain("DESCRIPTION:9:00 AM\\, Lisbon time\r\n");
    expect(await t.of("Bolt to the ferry dock", t.lee)).toBe("");
  });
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

describe("a calendar's own link", () => {
  const feed = (t: Awaited<ReturnType<typeof trip>>, token: string) => t.browser().raw("GET", `/calendar/${token}.ics`);
  it("shows one person's days to a calendar that isn't signed in, and what changes in them", async () => {
    const t = await trip();
    expect((await t.view(t.pat)).calendar).toBeNull();
    const token = (await t.pat.ok("PUT", `${t.T}/calendar`, { on: true })).calendar as string;
    await t.robin.ok("POST", `${t.T}/items`, { title: "Kayaks", day: "2027-07-11", at: "10:00" });
    const res = await feed(t, token), text = await res.text();
    expect(res.headers.get("Content-Type")).toContain("text/calendar");
    expect(text).toContain("SUMMARY:Kayaks");
    expect(text).toContain("REFRESH-INTERVAL");
    // Pressing it again doesn't make another, which would stop the first.
    expect((await t.pat.ok("PUT", `${t.T}/calendar`, { on: true })).calendar).toBe(token);
    expect((await t.view(t.robin)).calendar).toBeNull();
    expect(JSON.stringify(await t.view(t.robin))).not.toContain(token);
  });
  it("leaves out what gets anyone in, and says where that is", async () => {
    const t = await trip();
    await t.house({ booked: true, checkIn: "2027-07-10", checkOut: "2027-07-17", doorCode: "4471", arriveNote: "The Wi-Fi is bluehouse", confirmation: "HMX99" });
    await t.robin.ok("POST", `${t.T}/items`, { title: "Ferry", day: "2027-07-11", at: "10:00", confirmation: "FER22" });
    const token = (await t.pat.ok("PUT", `${t.T}/calendar`, { on: true })).calendar as string, text = await (await feed(t, token)).text();
    for (const secret of ["4471", "bluehouse", "HMX99", "FER22"]) expect(text).not.toContain(secret);
    expect(text).toContain("How to get in is in");
    expect(await (await t.pat.raw("GET", `${t.T}/calendar.ics`)).text()).toContain("Door code: 4471");
  });
  it("stops when it's turned off, when they aren't coming, and when their link is replaced", async () => {
    const t = await trip(), make = async () => (await t.pat.ok("PUT", `${t.T}/calendar`, { on: true })).calendar as string;
    const first = await make();
    await t.pat.ok("PUT", `${t.T}/calendar`, { on: false });
    expect((await feed(t, first)).status).toBe(404);
    const second = await make();
    expect(second).not.toBe(first);
    await t.robin.ok("POST", `${t.T}/people/${t.ids.pat}/off`, { out: [] });
    expect((await feed(t, second)).status).toBeGreaterThanOrEqual(400);
    expect((await feed(t, "")).status).toBe(404);
  });
  it("stops when a planner makes them a new link", async () => {
    const t = await trip(), token = (await t.pat.ok("PUT", `${t.T}/calendar`, { on: true })).calendar as string;
    const app = await t.robin.call("POST", `${t.T}/people/${t.ids.pat}/link`, {});
    expect(app.status).toBe(200);
    expect((await feed(t, token)).status).toBe(404);
  });
});
