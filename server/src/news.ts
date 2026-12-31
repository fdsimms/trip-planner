// Telling planners what's new: the list on their Home, and an email soon after a part of a place doesn't work for someone.
// The email goes out with the answer. A planner with notifications on gets one of those instead (notify.ts).
import type { DB } from "./db.ts";
import type { Body } from "./check.ts";
import type { Me } from "./trips.ts";
import type { For } from "./answering.ts";
import { problemMail, type Mail } from "./mail.ts";
import { type News, problemLine } from "../../shared/news.ts";
import { standing, staysHere } from "../../shared/rules.ts";
import { ANSWERS } from "../../shared/rules.ts";
import { partTitle } from "../../shared/parts.ts";
import { isAsked } from "../../shared/asked.ts";
import type { DateChoice, Part, Stay, StayFacts } from "../../shared/types.ts";

/** What a planner hasn't seen yet, or all that still stands, without what they said for someone themselves. Nobody else is told any of it. */
export function newsFor(db: DB, on: Me, stays: Pick<Stay, "id" | "answers" | "petPeople" | "who" | "checkIn" | "checkOut">[], dates: { asking: boolean; choices: DateChoice[] }, which: "new" | "all" = "new"): News[] {
  if (!on.me.planner) return [];
  const seen = new Map((db.prepare("SELECT thing_id, at FROM news_seen WHERE person_id = ?").all(on.me.id) as { thing_id: string; at: string }[]).map((s) => [s.thing_id, s.at]));
  const isNew = (thing: string, at: string | null): at is string => !!at && (which === "all" || at > [seen.get(thing) ?? "", seen.get("all") ?? ""].sort()[1]);
  const others = on.people.filter((p) => p.id !== on.me.id && isAsked(p));
  const out: News[] = [];
  const when = db.prepare("SELECT person_id, part, at FROM answers WHERE stay_id = ?");
  for (const stay of stays) {
    const times = when.all(stay.id) as { person_id: string; part: Part; at: string | null }[];
    for (const p of others) {
      if (!staysHere(stay, p)) continue;
      for (const w of standing(stay, p).worries) {
        if (w.by === on.me.id) continue;
        const at = times.find((t) => t.person_id === p.id && t.part === w.part)?.at ?? null;
        if (isNew(stay.id, at)) out.push({ kind: "stay", stayId: stay.id, personId: p.id, part: w.part, answer: w.answer as "unsure" | "no", note: w.note, at, by: w.by });
      }
    }
  }
  if (dates.asking) {
    const last = db.prepare("SELECT a.at, a.by FROM date_answers a JOIN date_choices c ON c.id = a.choice_id WHERE c.trip_id = ? AND a.person_id = ? AND a.by IS NOT ? ORDER BY a.at DESC LIMIT 1");
    for (const p of others) {
      const { at, by } = (last.get(on.trip.id, p.id, on.me.id) ?? { at: null, by: null }) as { at: string | null; by: string | null };
      if (isNew("dates", at)) out.push({ kind: "dates", personId: p.id, works: dates.choices.filter((c) => c.answers.some((a) => a.personId === p.id && a.answer === "works")).length, total: dates.choices.length, at, by });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Someone has been shown what's new about one thing, about several (`things`) or about "all" of them, up to this moment. The dates are "dates". */
export function sawNews(db: DB, on: Me, b: Body) {
  const upTo = String(b.upTo ?? "");
  if (!upTo || upTo.length > 30) return;
  const isHere = db.prepare("SELECT EXISTS (SELECT 1 FROM stays WHERE id = ?1 AND trip_id = ?2) OR EXISTS (SELECT 1 FROM changes WHERE thing_id = ?1 AND trip_id = ?2) AS here");
  const see = db.prepare("INSERT INTO news_seen (person_id, thing_id, at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET at = MAX(at, excluded.at)");
  for (const thing of (Array.isArray(b.things) ? b.things.slice(0, 200) : [b.thing]).map(String))
    if (thing === "all" || thing === "dates" || (isHere.get(thing, on.trip.id) as { here: number }).here) see.run(on.me.id, thing, upTo);
}

/**
 * The emails to send now that someone has said a part isn't right. One for each planner about each person and place, until
 * that planner has looked at the place: going through all of it is one email. `unsent` takes it back if it didn't go out.
 * `pushed` is whether they get a notification about it.
 */
export function problemMails(db: DB, on: Me, { person: who, by }: For, stayId: string, { title, kind }: Pick<StayFacts, "title" | "kind">, parts: Part[], url: string, at: string, pushed: (person: string) => boolean): { mail: Mail; unsent: () => void }[] {
  const of = db.prepare("SELECT part, answer, note FROM answers WHERE stay_id = ? AND person_id = ? AND part = ?");
  // More than one is about a hotel, where they're all said at once.
  const given = parts.flatMap((part) => { const a = of.get(stayId, who.id, part) as { part: Part; answer: "unsure" | "no" | "works"; note: string } | undefined; return a && a.answer !== "works" ? [{ ...a, answer: a.answer }] : []; });
  const [first] = given;
  if (!first) return [];
  const out: { mail: Mail; unsent: () => void }[] = [];
  for (const p of on.people) {
    if (!p.planner || p.id === on.me.id || p.id === who.id || !p.email || p.no_alerts || pushed(p.id)) continue;
    const key = [p.id, who.id, stayId] as const;
    const last = db.prepare("SELECT at FROM alerts_sent WHERE planner_id = ? AND person_id = ? AND stay_id = ?").get(...key) as { at: string } | undefined;
    const looked = db.prepare("SELECT MAX(at) AS at FROM news_seen WHERE person_id = ? AND thing_id IN (?, 'all')").get(p.id, stayId) as { at: string | null };
    if (last && !(looked.at && looked.at >= last.at)) continue;
    db.prepare("INSERT INTO alerts_sent (planner_id, person_id, stay_id, at) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET at = excluded.at").run(...key, at);
    out.push({
      mail: problemMail(p.email, {
        subject: given.length > 1 ? (first.answer === "unsure" ? `${who.name} isn't sure about ${title}` : `${title} doesn't work for ${who.name}`) : problemLine(who.name, first.part, first.answer, kind),
        trip: on.trip.title, place: title, answers: given.map((a) => `${partTitle(a.part, kind, who.name)}: ${ANSWERS[a.answer]}`), note: given.map((a) => a.note).find(Boolean) ?? "", from: by ? `${on.me.name} answered for ${who.name}.` : "",
        link: `${url}/#/t/${on.trip.id}/house/${stayId}`, stop: `${url}/#/t/${on.trip.id}/email`,
      }),
      unsent: () => void db.prepare("DELETE FROM alerts_sent WHERE planner_id = ? AND person_id = ? AND stay_id = ? AND at = ?").run(...key, at),
    });
  }
  return out;
}
