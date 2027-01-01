import { describe, expect, it } from "vitest";
import { addressMessage, dayMessage, howToGetIn, itemMessage, owesMessage } from "../../shared/sending.ts";
import type { Stay } from "../../shared/types.ts";
import { trip } from "./helpers.ts";

const TODAY = "2027-07-09", SAT = "2027-07-10", SUN = "2027-07-11", MON = "2027-07-12";
const made = async () => {
  const t = await trip();
  await t.house({ title: "Cliff house", address: "12 Shore Road, Gull Cove", checkIn: SAT, checkOut: MON, checkInFrom: "16:00", checkOutBy: "10:00", booked: true, shown: true, doorCode: "4471", arriveNote: "The key is in the box.", leaveNote: "Put it back.", confirmation: "HM-20418", phone: "+1 902 555 0143" });
  /** `on` is who says they're in. */
  const add = async (body: object, on: string[] = []) => {
    const old = new Set((await t.view(t.robin)).items.map((i) => i.id)), { items } = await t.robin.ok("POST", `${t.T}/items`, body), item = items.find((i: { id: string }) => !old.has(i.id));
    for (const person of on) await t.robin.ok("PUT", `${t.T}/items/${item.id}/coming`, { coming: true, person });
    return item;
  };
  const says = async (day: string, who = t.pat, today = TODAY) => dayMessage(await t.view(who), day, today);
  return { ...t, add, says };
};

describe("a day, to send", () => {
  it("has the plan with where each thing is, and where they sleep", async () => {
    const t = await made();
    await t.add({ title: "Boat tour", day: SUN, at: "09:00", until: "11:30", place: "Gull Cove Pier", confirmation: "GC2291", note: "Gate 9913" });
    await t.add({ kind: "eat", title: "Dinner at Nona", day: SUN, at: "19:00", place: "40 Main Street, Gull Cove", status: "optional" });
    await t.add({ title: "Golf", day: SUN, status: "skipped" });
    const plan = `Sunday, July 11

9:00 AM: Boat tour
Gull Cove Pier

7:00 PM: Dinner at Nona (optional)
40 Main Street, Gull Cove

`;
    expect(await t.says(SUN)).toBe(`${plan}That night: Cliff house\n12 Shore Road, Gull Cove`);
    expect(await t.says(SUN, t.pat, SUN)).toBe(`${plan}Tonight: Cliff house\n12 Shore Road, Gull Cove`);
  });
  it("never has a door code, a confirmation number, a note or a place only planners see", async () => {
    const t = await made();
    await t.add({ title: "Boat tour", day: SAT, at: "09:00", confirmation: "GC2291", note: "Gate 9913", url: "https://boats.example/manage/GC2291" });
    await t.house({ title: "Secret lodge", address: "1 Hidden Way", checkIn: MON, checkOut: "2027-07-13", booked: true });
    await t.robin.ok("PUT", `${t.T}/days/${SAT}`, { note: "Gate 9913" });
    const v = await t.view(t.robin), planners = { ...v, stays: v.stays.map((s) => (s.title === "Secret lodge" ? { ...s, shown: false } : s)) };
    for (const day of [SAT, SUN, MON]) expect(dayMessage(planners, day, TODAY)).not.toMatch(/4471|HM-20418|GC2291|9913|The key|Put it back|Secret|Hidden/);
  });
  it("says who something is for, who checks out, who's going and who's doing what", async () => {
    const t = await made();
    await t.add({ kind: "flight", title: "Fly home", day: MON, at: "17:10", until: "18:35", from: "Halifax (YHZ)", to: "Toronto (YYZ)", airline: "Air Canada", flightNumber: "AC 611" }, [t.ids.pat, t.ids.lee]);
    await t.pat.ok("POST", `${t.T}/items`, { kind: "taxi", airline: "Uber", to: "the airport", place: "9 Maple Lane", day: MON, at: "14:00", who: [t.ids.pat] });
    await t.robin.ok("POST", `${t.T}/jobs`, { title: "Return the key", day: MON, at: "10:00", who: t.ids.lee });
    expect(await t.says(MON, t.lee)).toBe(`Monday, July 12

By 10:00 AM: Check out of Cliff house

2:00 PM: Uber to the airport, for Pat

5:10 PM: Fly home, for Pat and Lee
Halifax (YHZ) to Toronto (YYZ)
Air Canada AC 611
Lands: 6:35 PM

Who's doing what:
Lee: Return the key at 10:00 AM.`);
  });
  it("has when to check in on the first night, and who's where when they're split", async () => {
    const t = await made();
    expect(await t.says(SAT)).toBe("Saturday, July 10\n\nThat night: Cliff house\n12 Shore Road, Gull Cove\nCheck in from: 4:00 PM");
    const v = await t.view(t.pat), [house] = v.stays, rest = v.people.filter((p) => p.id !== t.ids.lee).map((p) => p.id);
    const split = { ...v, stays: [{ ...house!, who: rest }, { ...house!, id: "b", title: "Beach hut", address: "", who: [t.ids.lee], checkInFrom: "" }] };
    expect(dayMessage(split, SUN, TODAY)).toMatch(/That night, for .+: Cliff house\n12 Shore Road, Gull Cove\n\nThat night, for Lee: Beach hut$/);
  });
  it("has a flight that lands that day, something that runs on, and how people get there", async () => {
    const t = await made();
    await t.add({ kind: "flight", title: "Overnight", day: SAT, at: "20:15", until: "09:30", daysLater: 1, from: "Oslo (OSL)", to: "Halifax (YHZ)" }, [t.ids.lee]);
    await t.add({ title: "Kayak rental", day: SAT, lastDay: MON, at: "09:00", until: "17:00" });
    expect(await t.says(SAT)).toContain("8:15 PM: Overnight, for Lee\nOslo (OSL) to Halifax (YHZ)\nLands: Sunday, July 11 at 9:30 AM");
    expect(await t.says(SUN)).toMatch(/^Sunday, July 11\n\nKayak rental\nDay 2 of 3\n\n9:30 AM: Land in Halifax \(YHZ\), for Lee\nOvernight/);
    await t.pat.ok("PUT", `${t.T}/travel/${t.ids.pat}`, { way: "there", how: "drive", at: "15:00", note: "From 9 Maple Lane" });
    const first = (await t.view(t.pat)).startsOn!;
    expect(await t.says(first)).toContain("3:00 PM: Pat gets there\nDriving");
    expect(await t.says(first)).not.toContain("Maple");
  });
  it("is nothing at all when there's nothing to say", async () => {
    const t = await trip();
    expect(dayMessage(await t.view(t.pat), SUN, TODAY)).toBe("");
  });
});

describe("tonight's address, to send", () => {
  it("leaves out how to get in until they say so", async () => {
    const t = await made(), s = (await t.view(t.pat)).stays[0]!;
    const text = "Tonight: Cliff house\n\nAddress: 12 Shore Road, Gull Cove\nCheck in from: 4:00 PM\nPhone number: +1 902 555 0143";
    expect(addressMessage(s, true)).toBe(text);
    expect(addressMessage(s, false)).toBe(text.replace("\nCheck in from: 4:00 PM", ""));
    expect(text + howToGetIn(s)).toBe(`${text}\nDoor or lockbox code: 4471\n\nThe key is in the box.`);
    expect([howToGetIn({ doorCode: "", arriveNote: "" }), howToGetIn({ doorCode: "", arriveNote: "Ring twice." })]).toEqual(["", "\n\nRing twice."]);
  });
  it("is a pin when there's no address, and nothing when that's not where it is or only planners can see it", async () => {
    const t = await made(), s = (await t.view(t.pat)).stays[0]!, pin: Stay = { ...s, address: "", town: "Gull Cove", phone: "", lat: 44.5, lng: -63.5, spot: "exact" };
    expect(addressMessage(pin, false)).toBe("Tonight: Cliff house\n\nTown: Gull Cove\nOn a map: https://www.google.com/maps/search/?api=1&query=44.5%2C-63.5");
    expect([addressMessage({ ...pin, spot: "rough" }, false), addressMessage({ ...pin, lat: null, lng: null }, false), addressMessage({ ...s, shown: false }, false)]).toEqual(["", "", ""]);
  });
});

describe("who owes whom, to send", () => {
  it("is by name, with currencies apart, and nothing once they're even", async () => {
    const t = await trip(), cost = (body: object) => t.robin.ok("POST", `${t.T}/costs`, { split: [t.ids.robin, t.ids.pat], ...body });
    expect(owesMessage(await t.view(t.pat))).toBe("");
    await cost({ title: "Groceries", cents: 9000, currency: "CAD", paidBy: t.ids.robin });
    await cost({ title: "Ferry", cents: 5000, currency: "USD", paidBy: t.ids.pat });
    const text = `Who owes whom\n${(await t.view(t.pat)).title}\n\nRobin to Pat: $25 USD\nPat to Robin: $45 CAD`;
    for (const who of [t.pat, t.robin, t.lee]) expect(owesMessage(await t.view(who))).toBe(text);
  });
  it("names both of two people who share money, in the same order for everyone", async () => {
    const t = await trip();
    await t.pat.ok("PUT", `${t.T}/purse`, { with: [t.ids.lee] });
    await t.robin.ok("POST", `${t.T}/costs`, { title: "Van", cents: 9000, currency: "CAD", paidBy: t.ids.robin, split: [t.ids.robin, t.ids.pat, t.ids.lee] });
    for (const who of [t.pat, t.lee, t.robin]) expect(owesMessage(await t.view(who))).toContain("\n\nPat and Lee to Robin: $60 CAD");
  });
});

describe("one thing on the plan, to send", () => {
  const flight = { kind: "flight", title: "Fly home", day: MON, at: "17:10", until: "18:35", from: "Halifax (YHZ)", to: "Toronto (YYZ)", airline: "Air Canada", flightNumber: "AC 611", confirmation: "QX7R2P", note: "Seats by gate 9913", url: "https://air.example/QX7R2P" };
  it("is its facts, one on each line", async () => {
    const t = await made();
    await t.add(flight, [t.ids.pat, t.ids.lee]);
    await t.add({ title: "Boat tour", day: SUN, at: "09:00", until: "11:30", place: "Gull Cove Pier", phone: "902-555-0199", status: "optional" });
    const v = await t.view(t.pat), says = (title: string) => itemMessage(v, v.items.find((i) => i.title === title)!);
    expect(says("Fly home")).toBe("Fly home\nMonday, July 12\n\nHalifax (YHZ) to Toronto (YYZ)\nAir Canada AC 611\nLeaves: 5:10 PM\nLands: 6:35 PM\nWho: Pat and Lee");
    expect(says("Boat tour")).toBe("Boat tour (optional)\nSunday, July 11\n\nStarts: 9:00 AM\nEnds: 11:30 AM\nPlace: Gull Cove Pier\nPhone number: 902-555-0199");
  });
  it("is nothing for an idea, a ride or what's skipped", async () => {
    const t = await made(), i = await t.add(flight);
    expect([{ day: null }, { kind: "taxi" }, { status: "skipped" }].map((more) => itemMessage({ people: [] }, { ...i, ...more }))).toEqual(["", "", ""]);
  });
  it("has a calendar file of its own, without what gets anyone in", async () => {
    const t = await made();
    await t.robin.ok("PATCH", t.T, { timeZone: "America/Halifax" });
    const item = await t.add({ ...flight, day: SUN }, [t.ids.lee]), ask = (who: typeof t.pat, id = item.id) => who.raw("GET", `${t.T}/items/${id}/calendar.ics`);
    const res = await ask(t.pat), text = (await res.text()).replaceAll("\r\n ", "");
    expect([res.status, res.headers.get("Content-Type"), res.headers.get("Content-Disposition")]).toEqual([200, "text/calendar; charset=utf-8", "attachment; filename=\"calendar.ics\"; filename*=UTF-8''Fly%20home.ics"]);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    for (const line of ["SUMMARY:Fly home", "DTSTART:20270711T201000Z", "DTEND:20270711T213500Z", "DESCRIPTION:5:10 PM\\, Halifax time\\nLands at 6:35 PM\\nHalifax (YHZ) to Toronto (YYZ)\\nAir Canada AC 611\\nWho: Lee"]) expect(text).toContain(line);
    expect(text).not.toMatch(/QX7R2P|9913|air\.example|X-WR-CALNAME/);
    // Only for somebody on the trip to fetch, and only for what can be sent.
    expect((await ask(t.browser())).status).toBeGreaterThanOrEqual(401);
    const ride = (await t.pat.ok("POST", `${t.T}/items`, { kind: "taxi", airline: "Uber", to: "the airport", place: "9 Maple Lane", day: SUN, at: "14:00" })).items.find((i: { kind: string }) => i.kind === "taxi");
    expect([(await ask(t.pat, ride.id)).status, (await ask(t.pat, "nope")).status]).toEqual([404, 404]);
  });
});
