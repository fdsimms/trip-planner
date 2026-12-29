import type { ReactNode } from "react";
import { addDays, dayText, daysBetween, rangeText, weekdayText } from "../../../shared/dates.ts";
import { openNights } from "../../../shared/rules.ts";
import { settleUp } from "../../../shared/costs.ts";
import { money } from "../../../shared/parts.ts";
import { nameOf, names, useTrip } from "../ctx.ts";
import { Icon } from "../ui.tsx";
import { Harbor } from "../art.tsx";
import { DayPlan } from "./Days.tsx";
import { StillToBook } from "../Booking.tsx";
import { isWaiting, waitingOn } from "../../../shared/remind.ts";
import { Tonight } from "./Houses.tsx";

export function Home() {
  const { trip, today } = useTrip();
  const before = daysBetween(today, trip.startsOn).length - 1;
  const during = today >= trip.startsOn && today <= trip.endsOn;
  const tomorrow = addDays(today, 1);
  return (
    <>
      <Harbor people={trip.people} />
      <div className="stack">
        <div>
          <h1>{during ? weekdayText(today) : trip.title}</h1>
          <p className="soft">{during ? `Day ${daysBetween(trip.startsOn, today).length} in ${trip.title}` : rangeText(trip.startsOn, trip.endsOn)}</p>
          {before > 0 && <p className="count"><b>{before}</b> {before === 1 ? "day" : "days"} to go</p>}
        </div>
        {during && <><DayPlan day={today} title="Today" /><Tonight night={today} /></>}
        <ForYou />
        {during && tomorrow <= trip.endsOn && <DayPlan day={tomorrow} title="Tomorrow" />}
        {before > 0 && <><StillToBook /><Planning /></>}
        {today > trip.endsOn && <p>Home again. <a href={`#/t/${trip.id}/costs`}>See who owes whom</a>, and thank whoever planned it.</p>}
      </div>
    </>
  );
}

/** What's waiting for this person: the first as one big button, and the rest as lines under it. */
function ForYou() {
  const { trip, me, planner, today } = useTrip();
  const T = `#/t/${trip.id}`;
  const todo: { title: string; text: ReactNode; label: string; href: string }[] = [];
  if (today <= trip.endsOn) {
    if (!me.wants) todo.push({ title: `${me.name}, what do you want in a house?`, text: "Four quick choices. We'll check every house for them.", label: "Say what you want", href: `${T}/wants` });
    for (const s of waitingOn(trip, me, today).stays) {
      const again = s.answers.some((a) => a.personId === me.id && a.stale);
      todo.push({ title: s.title, text: `${again ? "Something changed since you looked." : "See what's around it, and if it's right for you."}${s.answerBy && s.answerBy >= today ? ` Please answer by ${dayText(s.answerBy)}.` : ""}`, label: again ? "Look again" : "Look around", href: `${T}/look/${s.id}` });
    }
    const open = trip.questions.filter((q) => q.mine == null && q.settled == null);
    if (open.length) todo.push({ title: open.length === 1 ? open[0].title : `${open.length} quick questions`, text: open.length === 1 ? "One tap." : "One tap each.", label: "Answer", href: `${T}/questions` });
  }
  const owe = today > trip.endsOn ? settleUp(trip.costs).filter((o) => o.from === me.id) : [];
  for (const o of owe) todo.push({ title: `You owe ${nameOf(trip, o.to)} ${money(o.cents, o.currency)}`, text: "Once you've paid, mark it so everyone knows.", label: "See the costs", href: `${T}/costs` });
  const [first, ...rest] = todo;
  if (!first) return today >= trip.startsOn || (planner && !trip.stays.length) ? null : <p className="note good"><b>Nothing needed from you.</b> Your lights are on.</p>;
  return (
    <section className="stack tight" aria-label="For you">
      <div className="call"><h2>{first.title}</h2><p>{first.text}</p><a className="btn dark" href={first.href}>{first.label}</a></div>
      {rest.length > 0 && <ul className="rows">{rest.map((t) => <li key={t.title}><a className="line" href={t.href}><span className="grow">{t.title}<span className="soft">{t.text}</span></span><Icon name="next" /></a></li>)}</ul>}
    </section>
  );
}

/** How the trip is coming along, before it starts. Planners are pointed at the next thing to do. */
function Planning() {
  const { trip, me, planner, today } = useTrip();
  const T = `#/t/${trip.id}`;
  const open = openNights(trip);
  const nights = daysBetween(trip.startsOn, trip.endsOn).length - 1;
  const empty = daysBetween(trip.startsOn, trip.endsOn).filter((d) => !trip.items.some((i) => i.day === d)).length;
  const ideas = trip.items.filter((i) => !i.day).length;
  const unsent = trip.people.filter((p) => !p.joined).length;
  const lines: [string, string, string][] = [
    ["houses", open.length ? `${nights - open.length} of ${nights} nights booked` : "Every night is booked", open.length ? `Nowhere yet: ${open.length > 3 ? `${open.length} nights` : open.map(dayText).join(", ")}` : [...new Set(trip.stays.filter((s) => s.booked).map((s) => s.town || s.title))].join(", then ")],
    ["ideas", ideas ? `${ideas} ${ideas === 1 ? "idea" : "ideas"} for things to do` : "What would you like to do?", ideas ? "Say which ones you're in for" : "Add the first idea"],
    ["days", empty ? `${empty} ${empty === 1 ? "day" : "days"} with nothing planned` : "Every day has a plan", "See day by day"],
  ];
  const slow = trip.people.filter((p) => p.joined && p.id !== me.id && isWaiting(waitingOn(trip, p, today))).map((p) => p.name);
  if (planner && slow.length) lines.unshift(["people", `Waiting for ${names(slow)}`, "Send a reminder"]);
  if (planner && unsent) lines.unshift(["people", unsent === 1 ? "1 person hasn't opened the trip" : `${unsent} people haven't opened the trip`, "Send them their links"]);
  return <section><h2>The trip so far</h2><ul className="rows">{lines.map(([p, a, b]) => <li key={p}><a className="line" href={`${T}/${p}`}><span className="grow"><b>{a}</b><span className="soft">{b}</span></span><Icon name="next" /></a></li>)}</ul></section>;
}
