// Makes server/src/airports.txt, the airports the app knows by their code. Run it again when an airport is missing:
//   node scripts/airports.mjs <airportsdata's airports.csv> <airports-json's airports.json>
// airportsdata (PyPI, MIT) has every code with where it is and its time zone. airports-json (npm, ISC) has OurAirports' own list, which is in the public
// domain and says which of them have regular flights. Only those get a name, so "Las Vegas" is the one people fly to and not the four others there.
import { readFileSync, writeFileSync } from "node:fs";

const [, , all, regular] = process.argv;
if (!all || !regular) throw new Error("Say where both lists are. The top of this file has how.");
/** One line of a CSV file with everything but numbers in quotes. */
const cells = (line) => [...line.matchAll(/"((?:[^"]|"")*)"|([^,"]+)|(?<=,|^)(?=,|$)/g)].map((m) => (m[1] ?? m[2] ?? "").replaceAll('""', '"'));
const [head, ...lines] = readFileSync(all, "utf8").trim().split("\n").map((l) => cells(l.trim()));
const at = Object.fromEntries(head.map((name, n) => [name, n]));
const flown = new Map(JSON.parse(readFileSync(regular, "utf8")).filter((a) => a.iata_code && (a.type === "large_airport" || a.scheduled_service === "yes")).map((a) => [a.iata_code, a]));

const zones = new Map();
for (const l of lines) {
  const code = l[at.iata];
  if (!/^[A-Z]{3}$/.test(code)) continue;
  const [lat, lng, zone, a] = [Number(l[at.lat]).toFixed(3), Number(l[at.lon]).toFixed(3), l[at.tz], flown.get(code)];
  // The two lists don't always call a town the same: one has it in the local language.
  const towns = a ? [...new Set([l[at.city], ...a.municipality.split(/[/(),]/)].map((t) => t.trim()).filter(Boolean))] : [];
  zones.set(zone, [...(zones.get(zone) ?? []), [code, lat, lng, a ? [l[at.name], ...towns].map((t) => t.replaceAll("|", " ")).join("|") : ""].filter(Boolean).join(" ")]);
}
const top = readFileSync(new URL("./airports-license.txt", import.meta.url), "utf8").trim().split("\n").map((l) => `# ${l}`.trim());
const out = [...top, ...[...zones].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([zone, list]) => [`@${zone}`, ...list.sort()])];
writeFileSync(new URL("../server/src/airports.txt", import.meta.url), out.join("\n") + "\n");
console.log(`${[...zones.values()].reduce((n, l) => n + l.length, 0)} airports, ${[...zones.values()].flat().filter((l) => l.includes("|")).length} with regular flights`);
