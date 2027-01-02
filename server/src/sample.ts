// Fills an empty database with a made-up trip and prints a link for each person, so every screen has something on it:
//   npm run sample            then npm run dev:api and npm run dev:web
//   npm run sample -- today   the same trip, happening now
// With it comes a long weekend whose dates nobody has picked.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";
import { addDays, dayKey } from "../../shared/dates.ts";
import { spansIn } from "../../shared/when.ts";
import { PARTS, type TripView } from "../../shared/types.ts";

const path = process.env.DATABASE_PATH ?? "./data/trips.db";
mkdirSync(dirname(path), { recursive: true });
const app = createApp(openDb(path), { starters: [], url: "", send: async () => {}, secureCookies: false, now: () => new Date() });

function browser() {
  let cookie = "";
  return async (method: string, p: string, body?: unknown): Promise<any> => {
    const res = await app.request(`http://localhost/api${p}`, { method, headers: body instanceof FormData ? { Cookie: cookie } : { "Content-Type": "application/json", Cookie: cookie }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
    cookie = res.headers.get("Set-Cookie")?.split(";")[0] ?? cookie;
    const json = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(`${method} ${p}: ${json.error}`);
    return json;
  };
}
/** A page with a few words on it, so there's a ticket to open. */
function pdf(...lines: string[]) {
  const words = `BT /F1 22 Tf 40 340 Td 34 TL ${lines.map((l) => `(${l}) Tj T*`).join(" ")} ET`;
  const parts = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${words.length} >>\nstream\n${words}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n";
  const starts = parts.map((x, i) => { const at = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return at; });
  const table = `xref\n0 6\n0000000000 65535 f \n${starts.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  return new Blob([`${out}${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${out.length}\n%%EOF`], { type: "application/pdf" });
}
const today = dayKey(new Date());
const from = process.argv.includes("today") ? addDays(today, -2) : addDays(today, 40);
const d = (n: number) => addDays(from, n);

const robin = browser();
const { id } = await robin("POST", "/trips", { title: "The North Shore", startsOn: from, endsOn: d(7), name: "Robin", others: ["Pat", "Lee", "Sam", "Alex", "Jo"] });
const T = `/trips/${id}`;
const v: TripView = await robin("GET", T);
const [r, p, l, s, a, j] = v.people.map((x) => x.id);
const [pat, lee, sam] = [browser(), browser(), browser()];
for (const [b, i] of [[pat, 1], [lee, 2], [sam, 3]] as const) await b("POST", "/enter", { token: v.people[i].token });

const nature = { around: "nature", neighbors: "far", stairs: "few", shower: "own", more: "Somewhere quiet, with a view of the water" };
// Pat hasn't added one, and Lee's was put in by Robin.
await robin("PATCH", `${T}/people/${r}`, { phone: "416-555-0120" });
await robin("PATCH", `${T}/people/${l}`, { phone: "416-555-0143" });
await sam("PATCH", `${T}/people/${s}`, { phone: "416-555-0155" });
await robin("PATCH", `${T}/people/${r}`, { wants: { around: "either", neighbors: "fine", stairs: "fine", shower: "fine", more: "", spend: "any" } });
// Two places a few hours apart, and Lee doesn't want the same in both. The cabin is more than Lee can spend.
await robin("POST", `${T}/stops`, { name: "Gull Cove", firstDay: d(0), lastDay: d(2) });
await robin("POST", `${T}/stops`, { name: "Birch Pond", firstDay: d(3), lastDay: d(7) });
const pond = ((await robin("GET", T)) as TripView).stops!.find((x) => x.name === "Birch Pond")!.id;
await lee("PATCH", `${T}/people/${l}`, { wants: { ...nature, spend: { max: 8000, currency: "CAD" }, at: { [pond]: { stairs: "fine" } } } });
await sam("PATCH", `${T}/people/${s}`, { wants: { ...nature, stairs: "fine", more: "", spend: { max: 12000, currency: "CAD" } } });

// Sam and Robin have a dog. The harbor house takes dogs, and nobody has asked the cabin yet.
await robin("POST", `${T}/pets`, { name: "Biscuit", kind: "dog", people: [r, s], weight: { amount: 45, unit: "lb" }, note: "House-trained, and good with kids" });

const room = (name: string, bed: string, steps: number, shower: string, people: string[], note = "") => ({ name, bed, steps, shower, note, people });
const stay = async (body: object) => (await robin("POST", `${T}/stays`, body)).made as string;
const h1 = await stay({
  title: "The harbor house", town: "Gull Cove", booked: true, shown: true, spot: "exact", address: "12 Water Street, Gull Cove", lat: 47.5706, lng: -52.6819, around: "town", neighbors: "next",
  aroundNote: "It's on the main road, with a store across from it. You can see the water from the upstairs windows.", doorSteps: 4, stairsNote: "The stairs inside have a railing on one side.",
  nearby: [{ what: "Groceries", minutes: 3, how: "walk" }, { what: "The lighthouse", minutes: 12, how: "drive" }, { what: "Whale boats", minutes: 25, how: "drive" }], totalCents: 128000, via: "Airbnb", cancelPolicy: "airbnb-limited", answerBy: from > today ? d(-20) : undefined, pets: { dog: "yes" }, petFeeCents: 7500, petLimit: { amount: 60, unit: "lb" }, petRules: "One dog, and not left alone in the house.",
  checkIn: d(0), checkOut: d(3), doorCode: "1234", checkInFrom: "16:00", checkOutBy: "10:00", leaveNote: "Leave the keys on the kitchen table.", arriveNote: "Arrive after 4 PM.\nThe Wi-Fi is Harbor, and the password is whale-tail.", confirmation: "HX42K", phone: "709-555-0112",
  rooms: [room("the front bedroom", "a queen", 13, "shared", [p, l], "The window faces the street."), room("the back bedroom", "a queen", 13, "shared", [r, s]), room("the den", "a sofa bed", 0, "shared", [a, j])],
});
const h2 = await stay({
  title: "The cabin on the pond", town: "Birch Pond", shown: true, spot: "rough", around: "alone", neighbors: "far", aroundNote: "It's at the end of a gravel road, with trees on three sides.", doorSteps: 1,
  nearby: [{ what: "Groceries", minutes: 20, how: "drive" }, { what: "The trail to the falls", minutes: 5, how: "walk" }], totalCents: 164000, cancelPolicy: "custom", cancelBy: d(-10), answerBy: from > today ? d(-25) : undefined, checkIn: d(3), checkOut: d(6),
  rooms: [room("the downstairs bedroom", "a king", 0, "own", [p, l]), room("the loft", "two singles", 11, "shared", [a, j]), room("the bunk room", "a queen", 0, "shared", [r, s])],
});
// Somewhere for the last night, which is a hotel: one page, with one answer.
const h3 = await stay({
  title: "The Runway Inn", kind: "hotel", town: "Gull Cove", shown: true, spot: "exact", address: "4 Airport Road, Gull Cove", around: "edge", totalCents: 42000, via: "Booking.com", cancelPolicy: "custom", cancelBy: d(3), checkIn: d(6), checkOut: d(7), checkInFrom: "15:00", checkOutBy: "11:00", phone: "709-555-0177",
  pets: { dog: "yes" }, petFeeCents: 2500, rooms: [room("Room 4", "2 queens", 0, "own", [r, s]), room("Room 5", "2 queens", 0, "own", [p, l]), room("Room 6", "2 singles", 0, "own", [a, j])],
});
await stay({ title: "The red cottage", checkInFrom: "16:00", checkOutBy: "11:00", town: "Gull Cove", around: "edge", neighbors: "near", checkIn: d(3), checkOut: d(6) });

const answers = async (b: typeof robin, h: string, over: Partial<Record<(typeof PARTS)[number], [string, string]>> = {}) => {
  for (const part of PARTS) {
    const key = ((await b("GET", T)) as TripView).stays.find((x) => x.id === h)!.keys[part];
    if (!key) continue;
    await b("PUT", `${T}/stays/${h}/answers`, { part, key, answer: over[part]?.[0] ?? "works", note: over[part]?.[1] ?? "" });
  }
};
await answers(robin, h1);
await answers(robin, h2);
await answers(sam, h1);
await answers(sam, h2);
for (const [b, answer, bothers, note] of [[sam, "works", [], ""], [lee, "unsure", ["cost"], "Is there a cheaper one that's as close?"]] as const) {
  await b("PUT", `${T}/stays/${h3}/answers`, { whole: true, key: ((await b("GET", T)) as TripView).stays.find((x) => x.id === h3)!.whole, answer, bothers, note });
}
await answers(lee, h1, { around: ["unsure", "I thought it would be on its own. Is the road loud at night?"] });

const item = async (b: typeof robin, body: object) => b("POST", `${T}/items`, body);
await item(robin, { kind: "flight", title: "Fly to Gull Cove", day: d(0), at: "09:15", until: "12:40", confirmation: "QX7T2L", note: "Be at the airport by 7:15." });
await item(robin, { kind: "car", title: "Pick up the van", day: d(0), at: "13:15", place: "Gull Cove Airport", confirmation: "88213" });
await item(robin, { kind: "do", title: "Lighthouse walk", day: d(1), at: "10:00", place: "Gull Cove Lighthouse", note: "Bring a warm coat. It's windy even in July.", driveMinutes: 12, status: "optional" });
await item(robin, { kind: "do", title: "Whale boat", day: d(2), at: "09:30", until: "12:00", place: "Gull Cove Wharf", confirmation: "WB-331", phone: "709-555-0131", driveMinutes: 25 });
await item(robin, { kind: "eat", title: "Fish and chips on the wharf", day: d(2), at: "18:00", place: "Gull Cove Wharf", phone: "709-555-0164" });
await item(robin, { kind: "drive", title: "Drive to the cabin", day: d(3), at: "11:00", driveMinutes: 190, note: "Get gas and groceries before leaving. There's nothing for the last hour." });
if (from > today) {
  await item(robin, { kind: "flight", title: "Fly home", day: d(7), at: "16:20", until: "19:45", book: true, bookBy: d(-30) });
  await item(robin, { kind: "do", title: "Puffin boat tour", place: "Gull Cove Wharf", book: true, bookBy: d(-37), note: "It fills up early in the summer." });
  const { items, me } = (await robin("GET", T)) as TripView;
  await robin("PUT", `${T}/items/${items.find((i) => i.title === "Puffin boat tour")!.id}/booker`, { person: me });
} else await item(robin, { kind: "flight", title: "Fly home", day: d(7), at: "16:20", until: "19:45", confirmation: "QX9M4B" });
const planned = async (title: string) => ((await robin("GET", T)) as TripView).items.find((i) => i.title === title)!.id;
const ticket = async (item: string, title: string, file: Blob, person?: string) => {
  const form = new FormData();
  for (const [k, x] of Object.entries({ item: await planned(item), title, ...(person ? { person } : {}) })) form.append(k, x);
  form.append("file", file, `${title}.pdf`);
  await robin("POST", `${T}/tickets`, form);
};
await ticket("Whale boat", "Boat tickets", pdf("Gull Cove Whale Boats", "6 people", "9:30 AM", "WB-331"));
await ticket("Fly to Gull Cove", "Seat 14C", pdf("Boarding pass", "Robin", "Seat 14C", "QX7T2L"), r);
await ticket("Fly to Gull Cove", "Seat 14D", pdf("Boarding pass", "Pat", "Seat 14D", "QX7T2L"), p);
// An evening where people split up.
await item(robin, { kind: "do", title: "Hockey game", day: d(1), at: "19:00", until: "21:30", place: "Gull Cove Arena" });
await item(robin, { kind: "do", title: "Stay home with Biscuit", day: d(1), at: "19:00", until: "21:30" });
for (const [title, who] of [["Hockey game", [r, p, l]], ["Stay home with Biscuit", [s]]] as const) for (const person of who) await robin("PUT", `${T}/items/${await planned(title)}/coming`, { coming: true, person });
await item(lee, { title: "Hike to the falls", place: "Birch Pond", note: "An easy hour each way." });
await item(sam, { title: "Kayak on the pond" });
await item(pat, { kind: "eat", title: "The bakery with the blue door", place: "Gull Cove" });
const ideas = ((await robin("GET", T)) as TripView).items.filter((i) => !i.day && !i.book);
await robin("PUT", `${T}/items/${ideas[0].id}/coming`, { coming: true });
await sam("PUT", `${T}/items/${ideas[0].id}/coming`, { coming: true });
await lee("PUT", `${T}/items/${ideas[1].id}/coming`, { coming: false });

await pat("POST", `${T}/comments`, { itemId: await planned("Kayak on the pond"), text: "Mornings are calmer." });
await lee("POST", `${T}/comments`, { itemId: await planned("Hike to the falls"), text: "Who has good boots?" });

await robin("POST", `${T}/questions`, { title: "Where should we spend the last night?", options: ["Near the airport", "One more night at the cabin", "I don't mind"], answerBy: from > today ? d(-20) : undefined });
const q = ((await robin("GET", T)) as TripView).questions[0].id;
await robin("PUT", `${T}/questions/${q}/vote`, { option: 0 });
await sam("PUT", `${T}/questions/${q}/vote`, { option: 1 });
for (const title of ["Bug spray", "First aid kit", "Binoculars", "A deck of cards"]) await robin("POST", `${T}/packing`, { title });
const packing = ((await robin("GET", T)) as TripView).packing;
await lee("PATCH", `${T}/packing/${packing[2].id}`, { bring: true });
for (const title of ["Rain jacket", "Walking shoes"]) await robin("POST", `${T}/packing`, { title, everyone: true });
for (const title of ["Coffee", "Bread", "Propane"]) await robin("POST", `${T}/packing`, { title, buy: true });
for (const [title, who, day, at] of [["Bring the van back", r, d(7), "13:30"], ["Make breakfast", l, d(1), "08:30"], ["Get groceries before the cabin", p, d(3), null], ["Find out if there's a grill", null, from > today ? d(-10) : null, null]] as const) await robin("POST", `${T}/jobs`, { title, who, day, at });
for (const [i, way, how, at] of [[r, "there", "fly", "12:40"], [p, "there", "fly", "12:40"], [l, "there", "fly", "15:05"], [s, "there", "drive", "18:00"], [r, "home", "fly", "16:20"]] as const) await robin("PUT", `${T}/travel/${i}`, { way, how, at });
const { cars: [van] } = (await robin("POST", `${T}/cars`, { title: "The van", driver: r, seats: 6, note: "Pick up at Gull Cove Airport at 1:15" })) as TripView;
for (const person of [p, l]) await robin("PUT", `${T}/cars/${van.id}/riding`, { person, riding: true });
await sam("POST", `${T}/cars`, { title: "Sam's car", driver: s, seats: 5 });
await robin("PATCH", T, { notes: "Rental car help: 555-0100\nWhale boats, if it's stormy: 555-0142\nPut your photos here: https://photos.example.com/north-shore" });
await robin("POST", `${T}/packing`, { title: "Rain jacket", mine: true });
const cove = ((await robin("GET", T)) as TripView).stops!.find((x) => x.name === "Gull Cove")!.id;
await robin("POST", `${T}/souvenirs`, { who: "Grandpa", what: "Maple candy", stopId: cove });
await robin("POST", `${T}/souvenirs`, { who: "Dog sitter" });
await robin("POST", `${T}/souvenirs`, { what: "A small print" });
await robin("POST", `${T}/souvenirs`, { what: "Fridge magnet", shared: true });
await robin("POST", `${T}/planned`, { title: "Rental van", cents: 64000, currency: "CAD", split: [] });
await robin("POST", `${T}/planned`, { title: "Food", cents: 25000, each: true, currency: "CAD", split: [] });
await robin("POST", `${T}/costs`, { title: "Deposit on the harbor house", cents: 64000, currency: "CAD", paidBy: r, split: [r, p, l, s, a, j], stayId: h1 });
await sam("POST", `${T}/costs`, { title: "Airport parking", cents: 4200, currency: "USD", paidBy: s, split: [s, l] });
await lee("POST", `${T}/costs`, { title: "Whale boat tickets", cents: 39000, currency: "CAD", paidBy: l, split: [r, p, l, s, a, j] });

// Everyone has seen all of that, and then a few things changed.
const pause = () => new Promise((done) => setTimeout(done, 20));
await pause();
for (const b of [robin, pat, lee, sam]) await b("PUT", `${T}/news/seen`, { thing: "all", upTo: new Date().toISOString() });
await pause();
await robin("PATCH", `${T}/items/${await planned("Fish and chips on the wharf")}`, { at: "19:30" });
await robin("PATCH", `${T}/items/${await planned("Hockey game")}`, { status: "skipped" });
await pat("POST", `${T}/costs`, { title: "Groceries for the harbor house", cents: 18000, currency: "CAD", paidBy: p, split: [r, p, l, s] });
// The boat gave some of it back, and Pat and Lee pay for things together.
await lee("POST", `${T}/costs`, { title: "Whale boat, one trip cancelled", cents: -12000, currency: "CAD", paidBy: l, split: [r, p, l, s, a, j] });
await robin("PUT", `${T}/purse`, { person: p, with: [l] });
await robin("PATCH", `${T}/cars/${((await robin("GET", T)) as TripView).cars.find((c) => c.title === "Sam's car")!.id}`, { driver: l });

console.log(`A sample trip from ${from}. Open one of these with npm run dev:web:`);
for (const x of v.people) console.log(`${x.name}: http://localhost:5173/#/p/${x.token}`);

// The same people, still choosing between long weekends in the fall. The fourth has a holiday on its Monday.
const year = Number(today.slice(0, 4)) + (today.slice(5) > "08-15" ? 1 : 0);
const weekend = await robin("POST", "/trips", { title: "A long weekend in the hills", scene: "mountains", name: "Robin", others: ["Pat", "Lee", "Sam", "Alex", "Jo"] });
const W = `/trips/${weekend.id}`;
const w: TripView = await robin("POST", `${W}/dates`, { choices: spansIn(5, 3, `${year}-09-17`, `${year}-11-10`).slice(0, 8), answerBy: addDays(today, 10) });
const alex = browser();
// w works, m could make it work, n can't, - no answer.
for (const [b, i, said, note] of [[robin, 0, "wwmwwwnw", ""], [lee, 2, "nnwwwm--", "I can't leave before 6 on Fridays."], [sam, 3, "wnwwwwmn", ""], [alex, 4, "wmnwmwwn", "I'd rather not drive home on a Sunday night."]] as const) {
  if (i) await b("POST", "/enter", { token: w.people[i].token });
  const given = [...said].flatMap((x, n) => (x === "-" ? [] : [[w.dates.choices[n].id, { w: "works", m: "maybe", n: "no" }[x]]]));
  await b("PUT", `${W}/dates/answers`, { answers: Object.fromEntries(given), note });
}
console.log("\nA long weekend with no dates yet:");
for (const x of w.people) console.log(`${x.name}: http://localhost:5173/#/p/${x.token}`);
