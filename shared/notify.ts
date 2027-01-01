import { isHotel, whyNow, worksForYou } from "./hotel.ts";
import { addDays, dayText, momentIn, nowIn, timeText, tripNow } from "./dates.ts";
import { isAsked, myQuestions, usesApp } from "./asked.ts";
import { affects, type Change, type DatesWas, type ItemWas, type JobWas } from "./changes.ts";
import { byLine, wordsOf } from "./changeWords.ts";
import { jobWhen, nobodyDoes } from "./jobs.ts";
import { BEFORE_DAWN, EVENING, longText } from "./leaving.ts";
import { waitingOn, workLeft } from "./remind.ts";
import { datesLeft } from "./when.ts";
import type { ItemKind, Person, TripView } from "./types.ts";

// What's worth a notification: only what needs somebody, or what they'd want to know that day. People are asked once, by a card on Home (the owner's choice,
// 31 December 2026, over asking after they've answered something), each phone or computer picks which kinds it gets (over only on or off), and whoever has added
// an email and has none on gets what needs them by email instead, one a day at most (over no email). Anyone near a phone can read what's on it, so none of
// them says a door code, a confirmation number, what someone wants in a place, or why a place or a job doesn't work for them.
//
// Everything here is what's so now. The server keeps what each person has been told (server/src/notify.ts), so nothing is said twice, and what they've dealt
// with in the meantime isn't said at all.

/** In the order they're in on the Notifications page. */
export const PUSH_KINDS = ["you", "plans", "leave", "planner"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
export const KIND_WORDS: Record<PushKind, { name: string; about: string }> = {
  you: { name: "Something needs you", about: "A new place, dates or a question to answer. A job or a booking, and again the day before it's due." },
  plans: { name: "Your plans for today or tomorrow change", about: "A new time, a new place, or something that's off." },
  leave: { name: "It's nearly time to leave", about: "For a flight, train, bus or ferry. The evening before, and half an hour before you have to leave." },
  planner: { name: "Something needs a planner", about: "Someone can't do a job, a place doesn't work for someone, or someone isn't coming anymore." },
};

export interface Notice {
  /** Names what it's about. Said again only once it has stopped being so in between, and never when it's `once`. */
  key: string;
  once?: boolean;
  kind: PushKind;
  title: string;
  lines: string[];
  /** The page it opens, after the trip's own address. */
  page: string;
  /** Told in the middle of the night too. */
  night?: boolean;
  /** Told right away. Anything else waits a moment, in case it's put back or there's more of it. */
  now?: boolean;
  /** What it takes the place of on the phone, when that isn't the same key: an earlier change to the same thing. */
  tag?: string;
  /** Something else that telling this has said as well. */
  covers?: string[];
}

/** Nothing is sent between these, on the phone's own clock, but what can't wait. */
export const isNight = (time: string): boolean => time >= "22:00" || time < "08:00";
/** How long before they have to leave. */
const LEAVE_SOON = 30;

// ---- What needs somebody ----

/** One thing that needs someone: the notification, and its line in the email. */
export interface Need { notice: Notice; row: string; under: string; /** What exactly is asked, so the email only goes when some of it is new. */ asked: string; /** When it's wanted. */ day: string | null }
const by = (day: string | null, today: string) => (day && day >= today ? `Please answer by ${dayText(day)}.` : "");

/** Everything that needs one person now. `today` is the day on their phone, and `day` the one on the trip. */
export function needsOf(trip: TripView, me: Person, today: string, day: string): Need[] {
  if (!isAsked(me) || !usesApp(me)) return [];
  const name = (id: string | null) => (trip.people.find((p) => p.id === id) ?? trip.off?.find((p) => p.id === id))?.name ?? "Someone";
  const out: Need[] = [];
  const need = (key: string, title: string, lines: string[], page: string, row: string, under: string, asked: string, when: string | null, more: Partial<Notice> = {}) =>
    out.push({ notice: { key, kind: "you", title, lines: lines.filter(Boolean), page, ...more }, row, under, asked, day: when });
  // Only what they can spend, from somebody who has said the rest, is asked on Home and nowhere else: it's one question, and it was added after many had answered.
  const { dates, wants, stays, questions } = waitingOn(trip, me, today);
  if (dates) {
    const sets = dates === 1 ? "1 set of dates to answer." : `${dates} sets of dates. One tap each.`, until = by(trip.dates.answerBy, today);
    need("dates", "Which dates work for you?", [sets, until], "dates", "Say which dates work for you", until || sets, `dates ${datesLeft(trip, me).map((c) => c.id).join()}`, trip.dates.answerBy);
  }
  if (wants) {
    const how = me.wantsBy ? `${name(me.wantsBy)} answered this for you. See if it's right.` : "Five quick choices.";
    need("wants", "What do you want in a place to stay?", [how], "wants", "Say what you want in a place to stay", how, "wants", null);
  }
  for (const s of stays) {
    const again = s.answers.some((a) => a.personId === me.id && a.stale && !a.by), why = whyNow(s, again, today), until = by(s.answerBy, today);
    need(`stay ${s.id}`, again ? `Look at ${s.title} again` : isHotel(s) ? worksForYou(s) : `New place to look at: ${s.title}`, [why, until], `look/${s.id}`, again ? `Look at ${s.title} again` : `Look at ${s.title}`, until || why, `stay ${s.id}${again ? " again" : ""}`, s.answerBy);
  }
  if (questions) for (const q of myQuestions(trip)) need(`question ${q.id}`, q.title, ["One tap to answer.", by(q.answerBy, today)], "questions", q.title, by(q.answerBy, today) || "One tap to answer.", `question ${q.id}`, q.answerBy);

  const { jobs, books } = workLeft(trip, me.id, day), tomorrow = addDays(day, 1);
  for (const j of jobs) {
    const when = jobWhen(trip, j, day), page = `packing/jobs/${j.id}`, due = `due ${j.id} ${j.day}`, asked = `job ${j.id} ${j.given?.at}`;
    if (j.given && j.given.by !== me.id && !j.seen) need(asked, `Your job: ${j.title}`, [when, `${name(j.given.by)} gave it to you`], page, j.title, when, asked, j.day, { covers: [due] });
    if (j.day === tomorrow) need(due, when.startsWith("By ") ? `Due tomorrow: ${j.title}` : `Your job tomorrow: ${j.title}`, [when], page, j.title, when, due, j.day, { once: true });
  }
  for (const i of books) {
    const when = i.bookBy ? `By ${dayText(i.bookBy)}` : "", page = `item/${i.id}`, due = `due ${i.id} ${i.bookBy}`, asked = `book ${i.id}`;
    if (i.bookerSeen === false) need(asked, `Your job: Book ${i.title}`, [when], page, `Book ${i.title}`, when, asked, i.bookBy, { covers: [due] });
    if (i.bookBy === tomorrow) need(due, `Due tomorrow: Book ${i.title}`, [when], page, `Book ${i.title}`, when, due, i.bookBy, { once: true });
  }
  return out;
}
/** The lines of the email, each thing once: a job that's new and due tomorrow is one. */
export const needRows = (needs: Need[]): Need[] => needs.filter((n) => !needs.some((o) => o.notice.covers?.includes(n.notice.key)));

// ---- What a planner has to sort out ----

function forPlanners(trip: TripView, me: Person): Notice[] {
  if (!me.planner) return [];
  const name = (id: string) => (trip.people.find((p) => p.id === id) ?? trip.off?.find((p) => p.id === id))?.name ?? "Someone";
  const out: Notice[] = [];
  const add = (key: string, title: string, line: string, page: string) => out.push({ key, kind: "planner", title, lines: [line], page });
  for (const j of trip.jobs ?? []) if (nobodyDoes(j) && j.cant && j.cant.personId !== me.id) add(`free ${j.id}`, `Nobody is doing this: ${j.title}`, `${name(j.cant.personId)} gave it back`, `packing/jobs/${j.id}`);
  for (const i of trip.items) if (i.book && !i.booker && i.cant && i.cant.personId !== me.id) add(`free ${i.id}`, `Nobody is booking ${i.title}`, `${name(i.cant.personId)} gave it back`, `item/${i.id}`);
  // One for each person and place, however much of it isn't right for them.
  const worries = new Map<string, { stay: string; person: string; no: boolean }>();
  for (const n of trip.news ?? []) if (n.kind === "stay") {
    const key = `worry ${n.stayId} ${n.personId}`;
    worries.set(key, { stay: n.stayId, person: n.personId, no: n.answer === "no" || !!worries.get(key)?.no });
  }
  for (const [key, w] of worries) {
    const place = trip.stays.find((s) => s.id === w.stay)?.title ?? "a place";
    add(key, w.no ? `Part of ${place} doesn't work for ${name(w.person)}` : `${name(w.person)} isn't sure about part of ${place}`, "Open it to see what.", `house/${w.stay}`);
  }
  for (const p of trip.people) if (p.leaving != null && p.id !== me.id) add(`leaving ${p.id}`, `${p.name} isn't coming anymore`, "Open the trip to see what else it changes.", "people");
  return out;
}

// ---- What changed for today or tomorrow ----

type Now = { day: string; time: string };
/** Whether a change is about today or tomorrow, and not only about what's already over. */
function isNear(c: Change, trip: TripView, me: string, now: Now): boolean {
  const tomorrow = addDays(now.day, 1), over = (from: string | null, to: string | null) => !!from && !!to && from <= tomorrow && to >= now.day;
  const either = <S>(says: (s: S) => boolean) => [c.before, c.after].some((s) => !!s && says(s as unknown as S));
  switch (c.what) {
    case "item": return either<ItemWas>((s) => over(s.day, s.lastDay ?? s.day)) && either<ItemWas>((s) => (s.lastDay ?? s.day) > now.day || (s.lastDay ?? s.day) === now.day && (!s.at || !!s.lastDay || (s.until ?? s.at) >= now.time));
    case "dates": return either<DatesWas>((s) => over(s.from, s.to));
    case "stay": case "room": { const s = trip.stays.find((x) => x.id === c.id); return over(s?.checkIn ?? null, s?.checkOut ?? null) || (c.what === "stay" && [c.before, c.after].some((x) => over(x?.checkIn ?? null, x?.checkOut ?? null))); }
    // Nothing says which day a car is for.
    case "car": case "ride": return over(trip.startsOn, trip.endsOn);
    // One they were given says so itself, and so does checking one off.
    case "job": return !!c.before && c.before.who === me && c.before.done === !!c.after?.done && either<JobWas>((s) => over(s.day, s.day));
    default: return false;
  }
}
/** The morning that's coming, or that it is. */
const morningOf = (now: Now) => (now.time >= "12:00" ? addDays(now.day, 1) : now.day);

function changedPlans(trip: TripView, me: Person, now: Now): Notice[] {
  const morning = morningOf(now);
  return (trip.changes ?? []).filter((c) => affects(c, me.id, trip) && isNear(c, trip, me.id, now)).flatMap((c): Notice[] => {
    const w = wordsOf(c, trip, now.day);
    if (!w) return [];
    const here = c.what === "item" && trip.items.some((i) => i.id === c.id);
    const page = c.what === "item" ? (here ? `item/${c.id}` : "changes") : c.what === "stay" || c.what === "room" ? (trip.stays.some((s) => s.id === c.id) ? `house/${c.id}` : "houses") : c.what === "job" ? (c.after ? `packing/jobs/${c.id}` : "packing/jobs") : c.what === "dates" ? "days" : "travel";
    const early = c.what === "item" && [c.before, c.after].some((s) => s?.day === morning && !!s.at && s.at < "12:00");
    const tag = `change ${c.what} ${c.id} ${c.who ?? ""}`;
    return [{ key: `${tag} ${c.at}`, tag, once: true, kind: "plans", title: w.title, lines: [...w.lines, byLine(c, w.did, trip)], page, night: early }];
  });
}
const MOST_NAMED = 4;
/** Several that came close together, as one. */
export function together(plans: Notice[]): Notice {
  if (plans.length === 1) return plans[0];
  const more = plans.length - MOST_NAMED, named = more > 1 ? plans.slice(0, MOST_NAMED) : plans;
  return { ...plans[0], title: `${plans.length} things changed on the plan`, lines: [...named.map((p) => p.title), ...(more > 1 ? [`And ${more} more`] : [])], page: "", covers: plans.map((p) => p.key) };
}

// ---- When to leave ----

const RIDES: Partial<Record<ItemKind, string>> = { flight: "flight", train: "train", bus: "bus", boat: "ferry" };
function timeToLeave(trip: TripView, me: Person, at: Date, there: Now): Notice[] {
  return (trip.leaves ?? []).filter((l) => l.who.includes(me.id)).flatMap((l): Notice[] => {
    const now = l.zone ? nowIn(l.zone, at) : there, what = RIDES[trip.items.find((i) => i.id === l.itemId)?.kind ?? "other"] ?? "trip";
    const left = l.zone ? (momentIn(l.zone, l.day, l.at).getTime() - at.getTime()) / 60_000 : NaN;
    const say = (key: string, when: string, more: Partial<Notice>): Notice => ({ key: `${key} ${l.itemId} ${l.day} ${l.at}`, tag: `leave ${l.itemId}`, once: true, kind: "leave", title: `Leave ${when} for your ${what}`, lines: l.minutes ? [`It's about ${longText(l.minutes)} of driving.`] : [], page: `item/${l.itemId}`, now: true, ...more });
    const soon = say("leave", `by ${timeText(l.at)}`, { night: true });
    if (left <= LEAVE_SOON && left > -5) return [soon];
    if (l.day === addDays(now.day, 1) && now.time >= EVENING) return [say("tomorrow", l.at < BEFORE_DAWN ? `tonight by ${timeText(l.at)}` : `by ${timeText(l.at)} tomorrow`, {})];
    return [];
  });
}

/** Everything one person would be told now. `trip` is what they're sent, so nothing here says what they couldn't see. `zone` is the one their phone is in. */
export function noticesFor(trip: TripView, at: Date, zone: string): Notice[] {
  const me = trip.people.find((p) => p.id === trip.me);
  if (!me || !isAsked(me) || !usesApp(me)) return [];
  const there = tripNow(trip, me, at, zone);
  return [...timeToLeave(trip, me, at, there), ...changedPlans(trip, me, there), ...needsOf(trip, me, nowIn(zone, at).day, there.day).map((n) => n.notice), ...forPlanners(trip, me)];
}
