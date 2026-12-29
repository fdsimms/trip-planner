import { useState } from "react";
import type { DateAnswer, DateChoice } from "../../../shared/types.ts";
import { dayText, monthText, rangeText } from "../../../shared/dates.ts";
import { bestFirst, datesLeft, holidayIn, nightsText, spansIn, upsets, weekdaysText, whoSaid, MOST_CHOICES, type Span } from "../../../shared/when.ts";
import { go, nameOf, names, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Icon, Nothing, Remove, Sheet } from "../ui.tsx";
import { Face } from "../art.tsx";

const SAID: [DateAnswer, string][] = [["works", "Works"], ["maybe", "Could make it work"], ["no", "Can't"]];
const Facts = ({ span }: { span: Span }) => <>{[weekdaysText(span), nightsText(span), holidayIn(span)].filter(Boolean).map((t) => <span key={t} className="soft">{t}</span>)}</>;

/** Agreeing on when to go. While nobody knows, this is what the Days tab shows too. */
export function Dates() {
  const { trip, me, planner, act } = useTrip();
  const { asking, choices, answerBy } = trip.dates;
  const left = datesLeft(trip, me.id).length;
  const [view, setView] = useState<"mine" | "all">(left ? "mine" : "all");
  const [adding, setAdding] = useState(false);
  const dated = trip.startsOn && trip.endsOn ? rangeText(trip.startsOn, trip.endsOn) : "";
  const add = planner && <Btn kind="small dark" onClick={() => setAdding(true)}><Icon name="plus" size={20} />Add dates</Btn>;
  const maker = adding && <AddDates onClose={() => setAdding(false)} />;
  if (!choices.length) return (
    <>
      <Head title={dated ? "Trip dates" : "When should we go?"} back={dated ? `#/t/${trip.id}/more` : undefined} />
      {dated && <p className="note good"><b>{dated}</b></p>}
      {planner ? <Nothing title={dated ? "Thinking of other dates?" : "Which dates could work?"}><p>Add a few, and everyone says which ones work for them. It can be a weekend, a week or anything else.</p><Btn kind="main" onClick={() => setAdding(true)}>Add dates</Btn></Nothing>
        : !dated && <Nothing title="No dates to choose from yet"><p>You'll see them here when there are some.</p></Nothing>}
      {maker}
    </>
  );
  return (
    <>
      <Head title={dated ? "Trip dates" : "When should we go?"} back={dated ? `#/t/${trip.id}/more` : undefined}>{asking && add}</Head>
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
              <p className="grow"><b>{rangeText(c.from, c.to)}</b><Facts span={c} /></p>
              <div className="choice">{SAID.map(([v, t]) => <button type="button" key={v} className={v} aria-pressed={mine(c) === v} onClick={() => say({ [c.id]: v })}>{t}</button>)}</div>
            </li>))}</ul>
        </section>
      ))}
      {left.length > 1 && <Btn onClick={() => say(Object.fromEntries(left.map((c) => [c.id, "works" as const])))}>{left.length === choices.length ? "They all work for me" : `The other ${left.length} all work for me`}</Btn>}
      <Field label="Anything to add?" area optional maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I can't leave before 6 on Fridays" hint="Everyone on the trip can see this." />
      {note.trim() !== saved && <Btn kind="dark" onClick={() => act("PUT", "/dates/answers", { note }, "Saved")}>Save the note</Btn>}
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
          <span className="grow"><b>{rangeText(c.from, c.to)}</b><Facts span={c} />
            <span className="faces" aria-hidden="true">{trip.people.map((p) => { const a = c.answers.find((x) => x.personId === p.id)?.answer; return <i key={p.id} className={a}><Face person={{ color: p.color, ready: a === "works" }} size={30} />{a && <svg viewBox="0 0 12 12"><path d={{ works: "M2.500 6.500 5 9l4.500-6", maybe: "M2.500 6h7", no: "M3 3l6 6M9 3 3 9" }[a]} /></svg>}</i>; })}</span>
            {all ? <span className="tag works">Works for everyone</span> : <span className="block">{said(w.no, "can't")}{said(w.maybe, "could make it work")}{!w.no.length && !w.maybe.length && <span>{w.works.length ? `Works for ${w.works.length} so far` : "No answers yet"}</span>}</span>}
          </span><Icon name="next" /></button></li>;
      })}</ul></section>
      {notes.length > 0 && <section><h2>What people said</h2><ul className="rows">{notes.map((n) => <li key={n.personId} className="line"><Face person={trip.people.find((p) => p.id === n.personId)!} /><span className="grow"><b>{nameOf(trip, n.personId)}</b><span className="block">{n.text}</span></span></li>)}</ul></section>}
      {shown && <OneDate choice={shown} asking={asking} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** One set of dates: who said what, and for a planner, what picking it would mean. */
function OneDate({ choice: c, asking, onClose }: { choice: DateChoice; asking: boolean; onClose: () => void }) {
  const { trip, planner, act, today } = useTrip();
  const w = whoSaid(c, trip.people);
  const { stays, plans } = upsets(trip, c);
  const rows = ([["Works", w.works], ["Could make it work", w.maybe], ["Can't", w.no], ["Hasn't answered", w.quiet]] as const).filter(([, l]) => l.length);
  return (
    <Sheet title={rangeText(c.from, c.to)} onClose={onClose}>
      <p className="grow"><Facts span={c} /></p>
      <dl className="saids">{rows.map(([t, l]) => <div key={t}><dt>{t}</dt><dd>{l.length === trip.people.length ? "Everyone" : names(l.map((p) => p.name))}</dd></div>)}</dl>
      {planner && asking && <>
        {stays.map((s) => <p key={s.id} className="note off"><b>{s.title} is booked for {rangeText(s.checkIn!, s.checkOut!)}.</b> That isn't all inside these dates.{s.cancelBy && (s.cancelBy >= today ? ` You can cancel it for free until ${dayText(s.cancelBy)}.` : ` The last day to cancel for free was ${dayText(s.cancelBy)}.`)}</p>)}
        {plans > 0 && <p className="note off">{plans === 1 ? "1 thing is" : `${plans} things are`} planned outside these dates. {plans === 1 ? "It" : "They"} will go back to Ideas.</p>}
        {w.no.length + w.quiet.length > 0 && <p className="note off">{[w.no.length ? `${names(w.no.map((p) => p.name))} can't come on these dates.` : "", w.quiet.length ? `${names(w.quiet.map((p) => p.name))} ${w.quiet.length === 1 ? "hasn't" : "haven't"} answered.` : ""].filter(Boolean).join(" ")}</p>}
        <Btn kind="main" onClick={async () => { if (await act("POST", `/dates/${c.id}/pick`, {}, "The dates are picked")) go(`/t/${trip.id}`); }}>{w.no.length ? "Pick these dates anyway" : "Pick these dates"}</Btn>
        <Remove label="Take these dates off the list" sure="Take them off, with everyone's answers?" onRemove={async () => { if (await act("DELETE", `/dates/${c.id}`, undefined, "Taken off")) onClose(); }} />
      </>}
    </Sheet>
  );
}

const LONG = [["5-2", "Friday to Sunday"], ["5-3", "Friday to Monday"], ["4-3", "Thursday to Sunday"], ["6-7", "A week, from a Saturday"], ["own", "Another length"], ["one", "I know the exact dates"]] as const;
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Lists every weekend between two days, say, to leave some out of, so nobody types ten sets of dates. */
function AddDates({ onClose }: { onClose: () => void }) {
  const { trip, act, today } = useTrip();
  const [long, setLong] = useState<(typeof LONG)[number][0]>("5-3");
  const [weekday, setWeekday] = useState(5);
  const [nights, setNights] = useState("4");
  const [f, setF] = useState({ from: "", to: "", by: trip.dates.answerBy ?? "" });
  const [out, setOut] = useState<string[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const n = Number(nights);
  const good = f.from && f.to && f.from <= f.to;
  const every = !good ? [] : long === "one" ? [{ from: f.from, to: f.to }] : long === "own" ? (Number.isInteger(n) && n >= 0 && n < 90 ? spansIn(weekday, n, f.from, f.to) : []) : spansIn(Number(long[0]), Number(long[2]), f.from, f.to);
  const here = every.filter((s) => trip.dates.choices.some((c) => c.from === s.from && c.to === s.to));
  const fresh = every.filter((s) => !here.includes(s));
  const picked = fresh.filter((s) => !out.includes(s.from));
  const room = MOST_CHOICES - trip.dates.choices.length;
  return (
    <Sheet title="Add dates to choose from" onClose={onClose}>
      <Choice label="How long is the trip?" value={long} options={LONG} onChange={(v) => { setLong(v); setOut([]); }} />
      {long === "own" && <><Choice label="Which day do you leave?" value={weekday} options={WEEK.map((d, i) => [i, d] as const)} onChange={setWeekday} /><Field label="How many nights?" type="number" min={0} max={89} inputMode="numeric" value={nights} onChange={(e) => setNights(e.target.value)} /></>}
      <div className="stack tight">
        {long !== "one" && <p className="label">Sometime between</p>}
        <div className="two"><Field label={long === "one" ? "First day" : "The earliest day"} type="date" min={today} value={f.from} onChange={set("from")} /><Field label={long === "one" ? "Last day" : "The latest day"} type="date" min={f.from || today} value={f.to} onChange={set("to")} /></div>
      </div>
      {good && !every.length && <p className="note off">There isn't room for that between those days. Pick a later last day.</p>}
      {here.length > 0 && <p className="note">{here.length === every.length ? "Those are already on the list." : `${here.length} more ${here.length === 1 ? "is" : "are"} already on the list.`}</p>}
      {long !== "one" && fresh.length > 0 && <div><p className="label">Leave out any you don't want</p><ul className="rows">{fresh.map((s) => { const on = !out.includes(s.from); return (
        <li key={s.from}><button type="button" className="line" role="checkbox" aria-checked={on} onClick={() => setOut(on ? [...out, s.from] : out.filter((x) => x !== s.from))}><span className={`check ${on ? "on" : ""}`}>{on && <Icon name="check" />}</span><span className="grow"><b>{rangeText(s.from, s.to)}</b><Facts span={s} /></span></button></li>); })}</ul></div>}
      <Field label="Ask everyone to answer by" type="date" optional min={today} value={f.by} onChange={set("by")} />
      {picked.length > room && <p className="note off">You can ask about up to {MOST_CHOICES} at once. Leave out {picked.length - room} more.</p>}
      <Btn kind="main" disabled={!picked.length || picked.length > room} onClick={async () => { if (await act("POST", "/dates", { choices: picked, answerBy: f.by }, "Added")) onClose(); }}>{picked.length > 1 ? `Add these ${picked.length}` : "Add these dates"}</Btn>
    </Sheet>
  );
}
