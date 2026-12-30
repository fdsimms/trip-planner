import { useSawNews } from "../NewNews.tsx";
import { type ReactNode, useState } from "react";
import type { Stay, DateAnswer, DateChoice } from "../../../shared/types.ts";
import { asDate, dayKey, dayText, monthText, nightsBetween, rangeText, weekdayText } from "../../../shared/dates.ts";
import { bestFirst, datesLeft, spansIn, upsets, tooLong, weekdaysText, whoSaid, MOST_CHOICES, type Span } from "../../../shared/when.ts";
import { go, nameOf, names, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Icon, Nothing, Remove, Sheet } from "../ui.tsx";
import { Face } from "../art.tsx";
import { Calendar } from "../Calendar.tsx";
import { useLeaving, useOpened } from "../unsaved.ts";
import { DateSpan } from "../DateSpan.tsx";

const SAID: [DateAnswer, string][] = [["works", "Works"], ["maybe", "Could make it work"], ["no", "Can't"]];

/** Agreeing on when to go. While nobody knows, this is what the Days tab shows too. */
export function Dates({ under }: { under?: ReactNode }) {
  useSawNews("dates");
  const { trip, me, planner, act } = useTrip();
  const { asking, choices, answerBy } = trip.dates;
  const left = datesLeft(trip, me.id).length;
  const [view, setView] = useState<"mine" | "all">(left ? "mine" : "all");
  const [adding, setAdding] = useState(false);
  const dated = trip.startsOn && trip.endsOn ? rangeText(trip.startsOn, trip.endsOn) : "";
  // More has a row for dates you haven't answered about. Otherwise a planner came through Trip settings.
  const back = dated ? `#/t/${trip.id}/${planner && !left ? "settings" : "more"}` : undefined;
  const add = planner && <Btn kind="small dark" onClick={() => setAdding(true)}><Icon name="plus" size={20} />Add dates</Btn>;
  const maker = adding && <AddDates onClose={() => setAdding(false)} />;
  if (!choices.length) return (
    <>
      <Head title={dated ? "Trip dates" : "When should we go?"} back={back} />
      {under}
      {dated && <p className="note good"><b>{dated}</b></p>}
      {planner ? <Nothing title={dated ? "Thinking of other dates?" : "Which dates could work?"}><p>Add a few, and everyone says which ones work for them. It can be a weekend, a week or anything else.</p><Btn kind="main" onClick={() => setAdding(true)}>Add dates</Btn></Nothing>
        : !dated && <Nothing title="No dates to choose from yet"><p>You'll see them here when there are some.</p></Nothing>}
      {maker}
    </>
  );
  return (
    <>
      <Head title={dated ? "Trip dates" : "When should we go?"} back={back}>{asking && add}</Head>
      {under}
      {!asking && <p className="note good"><b>We're going {dated}.</b></p>}
      {asking && dated && <p className="note">The trip is {dated} for now. That stays until other dates are picked.</p>}
      {asking && <div className="stack narrow tight">
        <Choice value={view} options={[["mine", "Your answers"], ["all", "Everyone's"]]} onChange={setView} />
        {left > 0 && <p><b>{left} left for you to answer.</b></p>}
        {answerBy && <p>Please answer by {dayText(answerBy)}.</p>}
      </div>}
      {asking && view === "mine" ? <Mine key={me.id} done={() => { setView("all"); scrollTo(0, 0); }} /> : <Everyone />}
      {planner && !asking && <Btn kind="ghost" onClick={() => act("POST", "/dates/again", {}, "Everyone can answer again")}>Ask about dates again</Btn>}
      {maker}
    </>
  );
}

/** One tap each. A tap shows at once, and goes back if it couldn't be saved. */
function Mine({ done }: { done: () => void }) {
  const { trip, me, act } = useTrip();
  const { choices, notes } = trip.dates;
  const [tapped, setTapped] = useState<Record<string, DateAnswer>>({});
  const saved = notes.find((n) => n.personId === me.id)?.text ?? "";
  const [note, setNote] = useState(saved);
  const mine = (c: DateChoice) => tapped[c.id] ?? c.answers.find((a) => a.personId === me.id)?.answer;
  const left = choices.filter((c) => !mine(c));
  const saveNote = () => act("PUT", "/dates/answers", { note }, "Note saved");
  // The answers above it save by themselves, so the note does too when they leave.
  useLeaving(() => { if (note.trim() !== saved) void saveNote(); });
  const say = async (answers: Record<string, DateAnswer>) => {
    setTapped((t) => ({ ...t, ...answers }));
    if (!(await act("PUT", "/dates/answers", { answers }))) setTapped((t) => Object.fromEntries(Object.entries(t).filter(([id]) => !(id in answers))));
  };
  const months = [...new Set(choices.map((c) => monthText(c.from)))];
  return (
    <div className="stack narrow">
      {months.map((m) => (
        <section key={m}><h2>{m}</h2>
          <ul className="rows">{choices.filter((c) => monthText(c.from) === m).map((c) => (
            <li key={c.id} className="when" role="group" aria-label={rangeText(c.from, c.to)}>
              <p><DateSpan span={c} /></p>
              <div className="choice">{SAID.map(([v, t]) => <button type="button" key={v} className={v} aria-pressed={mine(c) === v} onClick={() => say({ [c.id]: v })}>{t}</button>)}</div>
            </li>))}</ul>
        </section>
      ))}
      {left.length > 1 && <Btn onClick={() => say(Object.fromEntries(left.map((c) => [c.id, "works" as const])))}>{left.length === choices.length ? "They all work for me" : `The other ${left.length} all work for me`}</Btn>}
      <Field label="Anything to add?" area optional maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I can't leave before 6 on Fridays" hint="Everyone on the trip can see this." />
      {note.trim() !== saved && <Btn kind="dark" onClick={saveNote}>Save the note</Btn>}
      {!left.length && <div className="call calm"><h2>That's all of them</h2><p>You can still change your answers.</p><Btn kind="dark" onClick={done}>See everyone's answers</Btn></div>}
    </div>
  );
}

function Everyone() {
  const { trip, planner } = useTrip();
  const { asking, choices, notes } = trip.dates;
  const [open, setOpen] = useState<string | null>(null);
  const shown = choices.find((c) => c.id === open);
  const slow = trip.people.filter((p) => datesLeft(trip, p.id).length);
  return (
    <div className="stack narrow">
      {slow.length > 0 && <div className="stack tight"><p>Still to answer: {names(slow.map((p) => p.name))}.</p>{planner && <a className="btn small" href={`#/t/${trip.id}/people`}>Send a reminder</a>}</div>}
      <section><h2>{asking ? "Best first" : "What everyone answered"}</h2><ul className="rows">{bestFirst(choices, trip.people).map((c) => {
        const w = whoSaid(c, trip.people);
        const all = w.works.length === trip.people.length;
        const said = (l: typeof trip.people, yes: string, some = yes) => l.length > 0 && <span>{l.length < 4 ? names(l.map((p) => p.name)) : `${l.length} people`} {l.length === 1 ? yes : some}</span>;
        return <li key={c.id}><button type="button" className="line whenline" onClick={() => setOpen(c.id)}>
          <span className="grow"><DateSpan span={c} />
            <span className="faces" aria-hidden="true">{trip.people.map((p) => { const a = c.answers.find((x) => x.personId === p.id)?.answer; return <i key={p.id} className={a}><Face person={p} size={30} />{a && <svg viewBox="0 0 12 12"><path d={{ works: "M2.500 6.500 5 9l4.500-6", maybe: "M2.500 6h7", no: "M3 3l6 6M9 3 3 9" }[a]} /></svg>}</i>; })}</span>
            {all ? <span className="tag works">Works for everyone</span> : <span className="block">{said(w.no, "can't")}{said(w.maybe, "could make it work")}{!w.no.length && !w.maybe.length && <span>{w.works.length ? `Works for ${w.works.length} so far` : "No answers yet"}</span>}</span>}
          </span><Icon name="next" /></button></li>;
      })}</ul></section>
      {notes.length > 0 && <section><h2>What people said</h2><ul className="rows">{notes.map((n) => <li key={n.personId} className="line"><Face person={trip.people.find((p) => p.id === n.personId)!} /><span className="grow"><b>{nameOf(trip, n.personId)}</b><span className="block">{n.text}</span></span></li>)}</ul></section>}
      {shown && <OneDate choice={shown} asking={asking} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** What moving off a booked place's dates would cost, as far as anyone knows. */
function cancelNote(s: Stay, today: string) {
  if (s.cancelPolicy === "none") return " It can't be refunded.";
  if (s.cancelBy && s.cancelBy >= today) return ` You can cancel it for free until ${dayText(s.cancelBy)}.`;
  if (s.partBy && s.partBy >= today) return ` You can get ${s.partPercent === 50 ? "half" : `${s.partPercent}%`} back until ${dayText(s.partBy)}.`;
  return s.cancelBy ? ` The last day to cancel for free was ${dayText(s.cancelBy)}.` : "";
}

/** One set of dates: who said what, and for a planner, what picking it would mean. */
function OneDate({ choice: c, asking, onClose }: { choice: DateChoice; asking: boolean; onClose: () => void }) {
  const { trip, planner, act, today } = useTrip();
  const w = whoSaid(c, trip.people);
  const { stays, plans } = upsets(trip, c);
  const rows = ([["Works", w.works], ["Could make it work", w.maybe], ["Can't", w.no], ["Hasn't answered", w.quiet]] as const).filter(([, l]) => l.length);
  return (
    <Sheet title={rangeText(c.from, c.to)} unsaved={false} onClose={onClose}>
      <p><DateSpan span={c} title={false} /></p>
      <dl className="saids">{rows.map(([t, l]) => <div key={t}><dt>{t}</dt><dd>{l.length === trip.people.length ? "Everyone" : names(l.map((p) => p.name))}</dd></div>)}</dl>
      {planner && asking && <>
        {stays.map((s) => <p key={s.id} className="note off"><b>{s.title} is booked for {rangeText(s.checkIn!, s.checkOut!)}.</b> That isn't all inside these dates.{cancelNote(s, today)}</p>)}
        {plans > 0 && <p className="note off">{plans === 1 ? "1 thing is" : `${plans} things are`} planned outside these dates. {plans === 1 ? "It" : "They"} will go back to Ideas.</p>}
        {w.no.length + w.quiet.length > 0 && <p className="note off">{[w.no.length ? `${names(w.no.map((p) => p.name))} can't come on these dates.` : "", w.quiet.length ? `${names(w.quiet.map((p) => p.name))} ${w.quiet.length === 1 ? "hasn't" : "haven't"} answered.` : ""].filter(Boolean).join(" ")}</p>}
        <Btn kind="main" onClick={async () => { if (await act("POST", `/dates/${c.id}/pick`, {}, "The dates are picked")) go(`/t/${trip.id}`); }}>{w.no.length ? "Pick these dates anyway" : "Pick these dates"}</Btn>
        <Remove label="Take these dates off the list" sure="Take them off, with everyone's answers?" onRemove={async () => { if (await act("DELETE", `/dates/${c.id}`, undefined, "Taken off")) onClose(); }} />
      </>}
    </Sheet>
  );
}

/** The last day of the month after this one: far enough for a few weekends, few enough to answer. */
const monthAfter = (day: string) => dayKey(new Date(asDate(day).getFullYear(), asDate(day).getMonth() + 2, 0, 12));
/** Two taps on a calendar, and every week like it can come too, to leave some out of, so nobody types ten sets of dates. */
function AddDates({ onClose }: { onClose: () => void }) {
  const { trip, act, today } = useTrip();
  const [{ from, to }, setSpan] = useState({ from: "", to: "" });
  const [weekly, setWeekly] = useState(true);
  const [until, setUntil] = useState("");
  const [by, setBy] = useState(trip.dates.answerBy ?? "");
  const [out, setOut] = useState<string[]>([]);
  const [, edited] = useOpened(by);
  const span = from && to ? { from, to } : null;
  const long = !!span && tooLong(span);
  const last = until || (to && monthAfter(from) >= to ? monthAfter(from) : to);
  const every = !span || long ? [] : weekly ? spansIn(asDate(from).getDay(), nightsBetween(from, to), from, last) : [span];
  const here = every.filter((s) => trip.dates.choices.some((c) => c.from === s.from && c.to === s.to));
  const fresh = every.filter((s) => !here.includes(s));
  const picked = fresh.filter((s) => !out.includes(s.from));
  const room = MOST_CHOICES - trip.dates.choices.length;
  return (
    <Sheet title="Add dates to choose from" unsaved={!!from || edited} onClose={onClose}>
      <div className="stack tight">
        <p role="status">{!from ? "Tap the first day, then the last day." : !to ? `First day: ${weekdayText(from)}. Now tap the last day.` : <b>{rangeText(from, to)}</b>}</p>
        <Calendar from={from} to={to} min={today} onChange={(from, to) => { setSpan({ from, to }); setUntil(""); setOut([]); }} />
      </div>
      {long && <p className="note off">That's more than 90 days. Pick an earlier last day.</p>}
      {span && !long && <div className="stack tight">
        <button type="button" className="line" role="checkbox" aria-checked={weekly} onClick={() => { setWeekly(!weekly); setOut([]); }}><span className={`check ${weekly ? "on" : ""}`}>{weekly && <Icon name="check" />}</span><b className="grow">{nightsBetween(from, to) < 7 ? `Add every ${weekdaysText(span)}` : "Add the same days every week"}</b></button>
        {weekly && <Field label="Repeat until" type="date" min={to} value={last} onChange={(e) => { setUntil(e.target.value); setOut([]); }} />}
      </div>}
      {span && !long && !every.length && <p className="note off">There isn't room for that before then. Pick a later day to repeat until.</p>}
      {here.length > 0 && <p className="note">{here.length === every.length ? "Those are already on the list." : `${here.length} more ${here.length === 1 ? "is" : "are"} already on the list.`}</p>}
      {fresh.length > 0 && <div><p className="label">{weekly ? "Leave out any you don't want" : "You're adding"}</p><ul className="rows">{fresh.map((s) => { const on = !out.includes(s.from); return (
        <li key={s.from}><button type="button" className="line" role="checkbox" aria-checked={on} onClick={() => setOut(on ? [...out, s.from] : out.filter((x) => x !== s.from))}><span className={`check ${on ? "on" : ""}`}>{on && <Icon name="check" />}</span><span className="grow"><DateSpan span={s} /></span></button></li>); })}</ul></div>}
      <Field label="Ask everyone to answer by" type="date" optional min={today} value={by} onChange={(e) => setBy(e.target.value)} />
      {picked.length > room && <p className="note off">You can ask about up to {MOST_CHOICES} at once. Leave out {picked.length - room} more.</p>}
      <Btn kind="main" disabled={!picked.length || picked.length > room} onClick={async () => { if (await act("POST", "/dates", { choices: picked, answerBy: by }, "Added")) onClose(); }}>{picked.length > 1 ? `Add these ${picked.length}` : "Add these dates"}</Btn>
    </Sheet>
  );
}
