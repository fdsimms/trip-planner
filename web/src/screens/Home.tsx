import { comingText } from "../../../shared/pets.ts";
import { PetFace } from "../petArt.tsx";
import { settled } from "../settled.ts";
import type { ReactNode } from "react";
import type { Cant } from "../../../shared/types.ts";
import { addDays, dayText, daysBetween, rangeText, runs, weekdayText } from "../../../shared/dates.ts";
import { isIdea, leftOut, nightNow, nowhereToSleep, openNights, planProblems, stayProblems, hasPlan } from "../../../shared/rules.ts";
import { bestFirst, datesLeft, isOver } from "../../../shared/when.ts";
import { afterTheyGo, noDriver, nobodyBrings, onlyTheirs, ridingText } from "../../../shared/off.ts";
import { money } from "../../../shared/parts.ts";
import { draftLine } from "../../../shared/sent.ts";
import { datesText, nameOf, names, personOf, useTrip } from "../ctx.ts";
import { Icon } from "../ui.tsx";
import { Face } from "../art.tsx";
import { Whos } from "../Who.tsx";
import { TripTop } from "../TripPhoto.tsx";
import { DayPlan, ItemSheet } from "./Days.tsx";
import { useState } from "react";
import { NewNews } from "../NewNews.tsx";
import { LastChance } from "../LastChance.tsx";
import { nobodyGets } from "../../../shared/souvenirs.ts";
import { StillToBook } from "../Booking.tsx";
import { TripSwitch } from "../TripSwitch.tsx";
import { YourTodos } from "../Todos.tsx";
import { YourJobs } from "../Jobs.tsx";
import { CantLine } from "../Cant.tsx";
import { fellThrough, jobDue } from "../../../shared/jobs.ts";
import { isWaiting, waitingOn } from "../../../shared/remind.ts";
import { whoSees } from "../SpendChoice.tsx";
import { isAsked, myQuestions, usesApp } from "../../../shared/asked.ts";
import { Offers } from "./Notifications.tsx";
import { LeftOut } from "../LookingBar.tsx";
import { Tonight } from "./Houses.tsx";
import { LeavingTonight } from "../Leaving.tsx";
import { isHotel, whyNow, worksForYou } from "../../../shared/hotel.ts";
import { dayAhead } from "../../../shared/tomorrow.ts";
import { GetReady } from "../Tomorrow.tsx";
import { WarningRows, warningsLeft } from "../Warnings.tsx";

export function Home() {
  const { trip, me, there } = useTrip();
  // Before, during and after go by the day where the trip is.
  const today = there.day;
  const { startsOn, endsOn } = trip;
  const before = startsOn ? daysBetween(today, startsOn).length - 1 : 0;
  const during = !!startsOn && !!endsOn && today >= startsOn && today <= endsOn;
  const tomorrow = addDays(today, 1), ahead = dayAhead(trip, me, there);
  return (
    <>
      <TripTop trip={trip} />
      <div className="home">
        <div className="stack">
          <div className="title">
            <div>
              <h1>{during ? weekdayText(today) : <TripSwitch />}</h1>
              <p className="soft">{during ? <TripSwitch before={`Day ${daysBetween(startsOn, today).length} in `} /> : datesText(trip)}</p>
            </div>
            {before > 0 && <p className="count"><b>{before}</b> {before === 1 ? "day" : "days"} to go</p>}
          </div>
          {ahead && <GetReady ahead={ahead} during={during} />}
          {during && !ahead && <><LeavingTonight /><DayPlan day={today} title="Today" moves now={there.time} /><Tonight /></>}
          <ForYou under={!!ahead} />
          <YourJobs />
          <LastChance />
          <YourTodos />
          <LeftOut what="own to-dos are" />
          <NewNews />
          <NewComments />
          <Problems />
          <Offers />
        </div>
        <div className="stack"><Coming /></div>
        <div className="stack">
          {during && tomorrow <= endsOn && !ahead && <DayPlan day={tomorrow} title="Tomorrow" moves />}
          {(before > 0 || !startsOn) && <><StillToBook but={ahead?.day} /><Planning /></>}
          {isOver(trip, today) && <p>Home again. <a href={`#/t/${trip.id}/costs`}>See who owes whom</a>, and thank whoever planned it.</p>}
        </div>
      </div>
    </>
  );
}

/** What's waiting for this person: the first as one big button, and the rest as lines under it. `under` is that tomorrow is above, which has the big one. */
function ForYou({ under }: { under: boolean }) {
  const { trip, me, planner, today } = useTrip();
  const T = `#/t/${trip.id}`;
  const todo: { title: string; text: ReactNode; label: string; href: string }[] = [];
  if (!isOver(trip, today)) {
    const { dates, wants, spend, stays } = waitingOn(trip, me, today);
    const { asking, choices, answerBy } = trip.dates;
    if (dates) todo.push({ title: "Which dates work for you?", text: `${dates === 1 ? "1 set of dates to answer." : `${dates} sets of dates. One tap each.`}${answerBy && answerBy >= today ? ` Please answer by ${dayText(answerBy)}.` : ""}`, label: "Choose dates", href: `${T}/dates` });
    else if (planner && !trip.startsOn && !choices.length) todo.push({ title: "When should you go?", text: "Add some dates, and everyone says which ones work for them.", label: "Add dates", href: `${T}/dates` });
    else if (planner && asking && choices.length && trip.people.every((p) => !datesLeft(trip, p).length)) todo.push({ title: "Everyone has answered about the dates", text: "Pick the ones that work best.", label: "Pick the dates", href: `${T}/dates` });
    if (wants) todo.push({ title: `${me.name}, what do you want in a place to stay?`, text: me.wantsBy ? `${nameOf(trip, me.wantsBy)} answered this for you. See if it's right.` : "Five quick choices. We'll check every place for them.", label: "Say what you want", href: `${T}/wants` });
    // Only for somebody who said the rest before this was asked, and only here (the owner's choice, 31 December 2026, over leaving it until they change something).
    const sees = whoSees(trip, me);
    if (spend) todo.push({ title: `${me.name}, what can you spend on places to stay?`, text: me.wants?.spendBy ? `${nameOf(trip, me.wants.spendBy)} answered this for you. See if it's right.` : `One question. ${sees ? `Only ${sees} can see your answer.` : "We'll check every place for it."}`, label: "Answer", href: `${T}/spend` });
    for (const s of stays) {
      const again = s.answers.some((a) => a.personId === me.id && a.stale && !a.by);
      todo.push({ title: isHotel(s) ? worksForYou(s) : s.title, text: <span className="pre">{[whyNow(s, again, today), s.answerBy && s.answerBy >= today && `Please answer by ${dayText(s.answerBy)}.`].filter(Boolean).join("\n")}</span>, label: again ? "Look again" : "Take a look", href: `${T}/look/${s.id}` });
    }
    const open = myQuestions(trip);
    if (open.length) todo.push({ title: open.length === 1 ? open[0].title : `${open.length} quick questions`, text: open.length === 1 ? "One tap." : "One tap each.", label: "Answer", href: `${T}/questions` });
  }
  // What's been forwarded in waits for a planner to check it.
  const sent = planner ? (trip.sent ?? []).filter((s) => !s.reading) : [];
  if (sent.length) {
    const from = names([...new Set(sent.map((s) => nameOf(trip, s.personId)))]);
    const one = sent.length === 1 && sent[0].drafts.length === 1 ? sent[0].drafts[0] : null;
    todo.unshift({ title: `${from} sent something in`, text: one ? draftLine(one) : `${sent.length} to check`, label: "Check it", href: `${T}/send` });
  }
  // Someone who said they aren't coming anymore, for a planner to take off the trip. Both of these are the first thing to do.
  if (planner) for (const p of trip.people.filter((x) => x.leaving != null && x.id !== me.id)) todo.unshift({ title: `${p.name} isn't coming anymore`, text: p.leaving ? `“${p.leaving}”` : "Work out the costs, and see what else changes.", label: `Take ${p.name} off the trip`, href: `${T}/off/${p.id}` });
  const { owes, who } = settled(trip), owe = isOver(trip, today) ? owes.filter((o) => o.from === me.id) : [];
  for (const o of owe) todo.push({ title: `${who(me.id, true)} owe ${who(o.to)} ${money(o.cents, o.currency)}`, text: "Once you've paid, mark it so everyone knows.", label: "See the costs", href: `${T}/costs` });
  const first = under ? undefined : todo[0], rest = under ? todo : todo.slice(1);
  if (!first && !rest.length) return under || (trip.startsOn && today >= trip.startsOn) || (planner && !trip.stays.length) ? null : <p className="note good"><b>Nothing needed from you.</b></p>;
  return (
    <section className="stack tight" aria-label="For you">
      {first && <div className="call"><h2>{first.title}</h2><p>{first.text}</p><a className="btn dark" href={first.href}>{first.label}</a></div>}
      {rest.length > 0 && <ul className="rows">{rest.map((t) => <li key={t.title}><a className="line" href={t.href}><span className="grow">{t.title}<span className="soft">{t.text}</span></span><Icon name="next" /></a></li>)}</ul>}
    </section>
  );
}

/** What others have said since this person last looked. It isn't something they have to do. */
function NewComments() {
  const { trip } = useTrip();
  const [open, setOpen] = useState<string | null>(null);
  const items = trip.items.filter((i) => i.talk?.unread.length);
  const stays = trip.stays.filter((s) => s.talk?.unread.length);
  const shown = trip.items.find((i) => i.id === open);
  if (!items.length && !stays.length && !shown) return null;
  const words = (title: string, from: string[]) => {
    const first = personOf(trip, from[0]);
    return <>{first && <Face person={first} />}<span className="grow"><b>{title}</b><span className="soft">{from.length} from {names([...new Set(from)].map((p) => nameOf(trip, p)))}</span></span><Icon name="next" /></>;
  };
  return (
    <>
      {(items.length > 0 || stays.length > 0) && <section><h2>New comments</h2><ul className="rows">
        {stays.map((s) => <li key={s.id}><a className="line" href={`#/t/${trip.id}/house/${s.id}`}>{words(s.title, s.talk.unread)}</a></li>)}
        {items.map((i) => <li key={i.id}><button type="button" className="line" onClick={() => setOpen(i.id)}>{words(i.title, i.talk.unread)}</button></li>)}
      </ul></section>}
      {shown && <ItemSheet item={shown} onClose={() => setOpen(null)} />}
    </>
  );
}

/** For a planner: bookings and rooms that don't add up, and things on the plan that nobody can be at. */
function Problems() {
  const { trip, me, planner, today, there } = useTrip();
  if (!planner || isOver(trip, today)) return null;
  // Before the trip these nights are under "The trip so far", and a planner with no bed tonight has a card about it (`Tonight`).
  const night = nightNow(trip, me, there);
  const open = trip.startsOn && there.day >= trip.startsOn && trip.stays.length ? runs(openNights(trip).filter((n) => n >= night)).filter((r) => r.from !== night || !nowhereToSleep(trip, me, night)) : [];
  const coming = new Set(trip.people.map((p) => p.id));
  const list: { title: string; facts?: string[]; who?: string[]; cant?: Cant | null; href: string }[] = [
    ...stayProblems(trip).map((p) => ({ ...p, href: `house/${p.stayId}` })),
    ...open.map(({ from, to }) => ({ title: `Nowhere to sleep ${from === to ? "on " : ""}${rangeText(from, to)}`, href: "houses" })),
    // What someone who isn't coming anymore was doing for the others.
    ...(trip.cars ?? []).filter(noDriver).map((c) => ({ title: `${c.title} has no driver`, facts: c.riders.length ? ["Riding in it:"] : [], who: c.riders, href: "travel" })),
    ...afterTheyGo(trip, there.day),
    ...(trip.jobs ?? []).filter(fellThrough).map((j) => ({ title: `Nobody is doing this: ${j.title}`, facts: [jobDue(trip, j, today), ...(j.cant ? [] : ["Not coming:"])].filter(Boolean), who: j.leftBy && !j.cant ? [j.leftBy] : [], cant: j.cant, href: `packing/jobs/${j.id}` })),
    ...trip.packing.filter(nobodyBrings).map((p) => ({ title: `Nobody is bringing ${p.title}`, href: "packing" })),
    ...trip.souvenirs.filter(nobodyGets).map((s) => ({ title: `Nobody is getting ${s.what}`, href: "packing/souvenirs/all" })),
    ...trip.items.filter((i) => onlyTheirs(i, coming) && (!i.day || i.day >= there.day)).map((i) => ({ title: `Nobody else is on ${i.title}`, facts: ["Not coming:"], who: i.in, href: `item/${i.id}` })),
    ...planProblems(trip).filter((p) => !p.day || p.day >= there.day).map((p) => ({ ...p, href: `item/${p.itemId}` })),
  ];
  const travel = warningsLeft(trip, there.day);
  if (!list.length && !travel.length) return null;
  return <section><h2>Check these</h2><ul className="rows"><WarningRows list={travel} />{list.map((p) => (
    <li key={[p.href, p.title, ...(p.facts ?? []), ...(p.who ?? [])].join()}><a className="line" href={`#/t/${trip.id}/${p.href}`}>
      <span className="grow"><b>{p.title}</b>{p.facts?.map((f) => <span key={f} className="soft">{f}</span>)}{!!p.who?.length && <Whos ids={p.who} />}{p.cant && <CantLine cant={p.cant} />}</span><Icon name="next" />
    </a></li>
  ))}</ul></section>;
}

/** Who's on the trip, and for a planner, who hasn't done their part, in words. */
function Coming() {
  const { trip, me, planner, today } = useTrip();
  const href = `#/t/${trip.id}/people`;
  const unopened = planner ? trip.people.filter((p) => !p.joined && usesApp(p)) : [];
  const unsent = unopened.length, allSent = unopened.every((p) => p.linkSent);
  const late = planner ? trip.people.filter((p) => p.id !== me.id && p.leaving == null && isWaiting(waitingOn(trip, p, today))) : [];
  const slow = late.filter((p) => p.joined && usesApp(p)).map((p) => p.name);
  // They're asked in person, so there's nobody to remind.
  const toAsk = late.filter((p) => !usesApp(p));
  return (
    <section><h2>{comingText(trip.people.length, trip.pets)}</h2>
      <ul className="rows">
        <li><a className="line" href={href} aria-label="See who's coming"><span className="grow everyone">{trip.people.map((p) => <Face key={p.id} person={p} />)}{trip.pets?.map((p) => <PetFace key={p.id} pet={p} />)}</span><Icon name="next" /></a></li>
        {slow.length > 0 && <li><a className="line" href={href}><span className="grow"><b>Waiting for {names(slow)}</b><span className="soft">Send a reminder</span></span><Icon name="next" /></a></li>}
        {toAsk.length > 0 && <li><a className="line" href={toAsk.length === 1 ? `#/t/${trip.id}/answer/${toAsk[0].id}` : href}><span className="grow"><b>Answer for {names(toAsk.map((p) => p.name))}</b><span className="soft">{toAsk.length === 1 ? `${toAsk[0].name} doesn't use the app` : "They don't use the app"}</span></span><Icon name="next" /></a></li>}
        {unsent > 0 && <li><a className="line" href={href}><span className="grow"><b>{unsent === 1 ? "1 person hasn't opened the trip" : `${unsent} people haven't opened the trip`}</b><span className="soft">{allSent ? (unsent === 1 ? "Their link was sent" : "Their links were sent") : unsent === 1 ? "Send them their link" : "Send them their links"}</span></span><Icon name="next" /></a></li>}
      </ul>
    </section>
  );
}

/** How the trip is coming along, before it starts. Planners are pointed at the next thing to do. */
function Planning() {
  const { trip, today } = useTrip();
  const T = `#/t/${trip.id}`;
  const open = openNights(trip);
  const nightsText = (list: string[]) => { const parts = runs(list); return parts.length > 3 ? `${list.length} nights` : parts.map((r) => rangeText(r.from, r.to)).join(", "); };
  // One person with nowhere to sleep doesn't make it a night that isn't booked, so they're named instead.
  const missing = leftOut(trip).map((l) => `Nowhere yet for ${l.people.length > 3 ? `${l.people.length} people` : names(l.people.map((p) => p.name))}: ${nightsText(l.nights)}`);
  const days = trip.startsOn && trip.endsOn ? daysBetween(trip.startsOn, trip.endsOn) : [];
  const nights = days.length - 1;
  const { choices } = trip.dates;
  const top = bestFirst(choices, trip.people)[0];
  const empty = days.filter((d) => !hasPlan(trip.items, d)).length;
  const ideas = trip.items.filter(isIdea).length;
  const lines: [string, string, ...string[]][] = [
    ...(!days.length ? [["dates", choices.length ? `${choices.length} ${choices.length === 1 ? "set" : "sets"} of dates to choose from` : "No dates to choose from yet", top?.answers.length ? `Best so far: ${rangeText(top.from, top.to)}` : ""], ["houses", trip.stays.length ? `${trip.stays.length} ${trip.stays.length === 1 ? "place" : "places"} to stay to look at` : "No places to stay yet", ""]] as [string, string, string][] : !nights && !trip.stays.length ? [] : [["houses", open.length ? `${nights - open.length} of ${nights} nights booked` : "Every night is booked", ...(open.length ? [`Nowhere yet: ${nightsText(open)}`] : missing.length ? [] : [[...new Set(trip.stays.filter((s) => s.booked).map((s) => s.town || s.title))].join(", then ")]), ...missing]] as [string, string, ...string[]][]),
    ["ideas", ideas ? `${ideas} ${ideas === 1 ? "idea" : "ideas"} for things to do` : "What would you like to do?", ideas ? "Say which ones you're in for" : "Add the first idea"],
    ...(days.length ? [["days", empty ? `${empty} ${empty === 1 ? "day" : "days"} with nothing planned` : "Every day has a plan", "See day by day"]] as [string, string, string][] : []),
  ];
  return <section><h2>The trip so far</h2><ul className="rows">{lines.map(([p, a, ...more]) => <li key={p}><a className="line" href={`${T}/${p}`}><span className="grow"><b>{a}</b>{more.filter(Boolean).map((b) => <span key={b} className="soft">{b}</span>)}</span><Icon name="next" /></a></li>)}</ul></section>;
}
