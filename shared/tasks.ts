import { isOver } from "./when.ts";
import { myQuestions } from "./asked.ts";
import { waitingOn } from "./remind.ts";
import { isIdea, isSkipped } from "./rules.ts";
import { jobsLeft } from "./jobs.ts";
import type { TripView } from "./types.ts";

/** Something the trip itself gives one person to do, for their to-do app. `key` stays the same for as long as it's the same thing. */
export interface TripTask {
  key: string;
  title: string;
  due: string | null;
  note: string;
  /** Where in the app to do it, after "#/t/<trip>/". */
  path: string;
  /** Whether checking it off is enough. Only a booking or a job is: an answer has to be given in the app. */
  canCheck: boolean;
}

/** What this person still has to do, as of today. Built from their own view of the trip, so it holds nothing they can't see. */
export function tripTasks(trip: TripView, today: string): TripTask[] {
  const me = trip.people.find((p) => p.id === trip.me);
  if (!me) return [];
  const out: TripTask[] = jobsLeft(trip, me.id, today).map((j) => ({ key: `job:${j.id}`, title: j.title, due: j.day, note: j.note, path: `packing/jobs/${j.id}`, canCheck: true }));
  if (isOver(trip, today)) return out;
  for (const i of trip.items) {
    // Somebody else is booking it, or it isn't happening. Planners have what nobody is booking yet too.
    if (!i.book || !(i.booker ? i.booker === me.id : me.planner) || (!isIdea(i) && isSkipped(i))) continue;
    out.push({ key: `book:${i.id}`, title: `Book: ${i.title}`, due: i.bookBy, note: [i.place, i.note].filter(Boolean).join("\n"), path: `item/${i.id}`, canCheck: true });
  }
  if (me.planner) {
    for (const s of trip.stays) {
      if (s.booked && s.cancelBy && s.cancelBy >= today) out.push({ key: `cancel:${s.id}`, title: `Last day to cancel ${s.title}`, due: s.cancelBy, note: "", path: `house/${s.id}`, canCheck: false });
    }
  }
  const w = waitingOn(trip, me, today);
  if (w.dates) out.push({ key: "dates", title: `Say which dates work for ${trip.title}`, due: trip.dates.answerBy, note: "", path: "dates", canCheck: false });
  for (const s of w.stays) out.push({ key: `look:${s.id}`, title: `Look at ${s.title}`, due: s.answerBy, note: "", path: `look/${s.id}`, canCheck: false });
  for (const q of myQuestions(trip)) out.push({ key: `question:${q.id}`, title: `Answer: ${q.title}`, due: q.answerBy, note: "", path: "questions", canCheck: false });
  if (w.wants) out.push({ key: "wants", title: `Say what you want in a place to stay for ${trip.title}`, due: null, note: "", path: "wants", canCheck: false });
  if (w.spend) out.push({ key: "spend", title: `Say what you can spend on places to stay for ${trip.title}`, due: null, note: "", path: "spend", canCheck: false });
  return out;
}

/**
 * What became of a key that isn't in `tripTasks` anymore: "done" when the thing was dealt with, so the task can be checked off,
 * and "gone" when there's nothing left to do about it.
 */
export function doneOrGone(trip: TripView, key: string): "done" | "gone" {
  const [kind, id] = key.split(":");
  const me = trip.people.find((p) => p.id === trip.me)!;
  if (kind === "book") return trip.items.some((i) => i.id === id && !i.book) ? "done" : "gone";
  if (kind === "job") return trip.jobs?.some((j) => j.id === id && j.done) ? "done" : "gone";
  if (kind === "look") return trip.stays.some((s) => s.id === id && s.answers.some((a) => a.personId === me.id)) ? "done" : "gone";
  if (kind === "question") return trip.questions.some((q) => q.id === id && q.mine != null) ? "done" : "gone";
  if (kind === "dates") return trip.dates.choices.length ? "done" : "gone";
  if (kind === "spend") return me.wants?.spend ? "done" : "gone";
  return kind === "wants" && me.wants ? "done" : "gone";
}
