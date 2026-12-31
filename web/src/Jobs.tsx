import { useEffect, useRef, useState } from "react";
import type { Job, TripView } from "../../shared/types.ts";
import { agoText } from "../../shared/changeWords.ts";
import { dayText, timeText } from "../../shared/dates.ts";
import { changed } from "../../shared/edits.ts";
import { usesApp } from "../../shared/asked.ts";
import { inOrder, isLate, jobDue, mayChangeJob } from "../../shared/jobs.ts";
import { workLeft } from "../../shared/remind.ts";
import { iconOf } from "../../shared/activities.ts";
import { bookText } from "./Booking.tsx";
import { CantLine, CantSheet, useOthersPlanning } from "./Cant.tsx";
import { api } from "./api.ts";
import { nameOf, personOf, useTrip } from "./ctx.ts";
import { newAbout, useSawNews } from "./NewNews.tsx";
import { RemindSheet } from "./Remind.tsx";
import { ItemSheet } from "./screens/Days.tsx";
import { linkFor } from "./screens/People.tsx";
import { Btn, Field, Icon, Remove, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";
import { Who } from "./Who.tsx";
import { WhoPick } from "./WhoPick.tsx";

/** Says they've been shown what they were given, jobs and things to book, so whoever gave it to them can tell. With no signal it waits for the next look. */
export function useSawJobs(ids: string[]) {
  const { trip, take } = useTrip(), key = ids.join(" ");
  useEffect(() => { if (key) api<TripView>("PUT", `/trips/${trip.id}/jobs/seen`, { ids: key.split(" ") }).then(take, () => {}); }, [key, trip.id, take]);
}
/** Whether whoever it was given to has yet to see it, for a planner. Nobody who doesn't use the app ever will. */
export function NotSeen({ who, seen }: { who: string | null; seen?: boolean }) {
  const { trip } = useTrip(), person = trip.people.find((p) => p.id === who);
  return person && person.id !== trip.me && seen === false && usesApp(person) ? <span className="soft">{person.name} hasn't seen this yet</span> : null;
}

const Due = ({ job: j }: { job: Job }) => {
  const { trip, today } = useTrip(), due = jobDue(trip, j, today);
  return due ? (isLate(j, today) ? <span className="block"><span className="tag no">{due}</span></span> : <span className="soft">{due}</span>) : null;
};
/** Checks a job off, or back on. It works with no signal. */
export function JobCheck({ job: j }: { job: Job }) {
  const { act } = useTrip();
  return <button type="button" className={`check ${j.done ? "on" : ""}`} role="checkbox" aria-checked={j.done} aria-label={j.title} onClick={() => act("PUT", `/jobs/${j.id}/done`, { done: !j.done })}>{j.done && <Icon name="check" size={20} />}</button>;
}

/** On Home: what this person has to do for the others, where it can be checked off (the owner's choice, 31 December 2026: shared/jobs.ts). What's
 *  checked off stays until they leave the page, so it can be taken back. A planner's own bookings are in "Still to book". */
export function YourJobs() {
  const { trip, me, planner, today } = useTrip();
  const [open, setOpen] = useState<string | null>(null);
  const left = workLeft(trip, me.id, today), books = planner ? [] : left.books;
  const shown = useRef(new Set<string>()).current, fresh = useRef(new Set<string>()).current;
  for (const j of left.jobs) { shown.add(j.id); if (j.seen === false) fresh.add(j.id); }
  for (const i of books) if (i.bookerSeen === false) fresh.add(i.id);
  useSawJobs([...left.jobs.filter((j) => j.seen === false).map((j) => j.id), ...books.filter((i) => i.bookerSeen === false).map((i) => i.id)]);
  const jobs = inOrder((trip.jobs ?? []).filter((j) => shown.has(j.id) && j.who === me.id));
  const job = trip.jobs?.find((j) => j.id === open), item = trip.items.find((i) => i.id === open);
  if (!jobs.length && !books.length && !job && !item) return null;
  return (
    <section aria-label="Your jobs">
      {(jobs.length > 0 || books.length > 0) && <><h2>Your jobs</h2><ul className="rows">
        {jobs.map((j) => <li key={j.id} className="line"><JobCheck job={j} /><button type="button" className="line grow" onClick={() => setOpen(j.id)}>
          <span className="grow"><b className={j.done ? "done" : ""}>{j.title}</b><Due job={j} />{fresh.has(j.id) && !j.done && <GivenBy job={j} />}</span><Icon name="next" /></button></li>)}
        {books.map((i) => <li key={i.id}><button type="button" className="line" onClick={() => setOpen(i.id)}><span className={`dot ${i.kind}`}><Icon name={iconOf(i)} size={20} /></span>
          <span className="grow"><b>Book {i.title}</b>{i.bookBy && (i.bookBy < today ? <span className="block"><span className="tag no">{bookText(i, today)}</span></span> : <span className="soft">{i.bookBy === today ? "By today" : `By ${dayText(i.bookBy)}`}</span>)}{fresh.has(i.id) && <span className="soft">A planner put you down for this</span>}</span><Icon name="next" /></button></li>)}
      </ul></>}
      {job && <JobSheet job={job} onClose={() => setOpen(null)} />}
      {item && <ItemSheet item={item} onClose={() => setOpen(null)} />}
    </section>
  );
}
/** "Noor gave you this today", for one they were given and didn't take. */
function GivenBy({ job: j }: { job: Job }) {
  const { trip, there } = useTrip();
  return j.given?.by ? <span className="soft"><Who id={j.given.by} /> gave you this {agoText(j.given.at, there.day)}</span> : null;
}

/** The Jobs list, in Lists. `first` is one to open right away. */
export function JobList({ first }: { first?: string }) {
  const { trip, me, planner, act } = useTrip();
  const [open, setOpen] = useState<string | null>(first ?? null);
  const [title, setTitle] = useState("");
  useSawNews(newAbout(trip, "job"));
  const all = trip.jobs ?? [], job = all.find((j) => j.id === open);
  useSawJobs(all.filter((j) => j.who === me.id && j.seen === false).map((j) => j.id));
  // What was done before is last. One that's checked off here stays where it is, so it can be taken back.
  const [under] = useState(() => new Set(all.filter((j) => j.done).map((j) => j.id)));
  const list = [...inOrder(all.filter((j) => !under.has(j.id))), ...inOrder(all.filter((j) => under.has(j.id)))];
  const give = (j: Job, who: string | null) => act("PATCH", `/jobs/${j.id}`, { who });
  const add = async () => { if (title.trim() && (await act("POST", "/jobs", { title }))) setTitle(""); };
  const row = (j: Job) => {
    const doer = personOf(trip, j.who), mine = j.who === me.id, coming = trip.people.find((p) => p.id === j.who);
    return (
      <li key={j.id} className="line">
        {/* Whoever doesn't use the app can't check theirs off, so a planner does. */}
        {(mine || (planner && !!coming && !usesApp(coming))) && <JobCheck job={j} />}
        <button type="button" className="line grow" onClick={() => setOpen(j.id)}><span className="grow"><b className={j.done ? "done" : ""}>{j.title}</b>{j.done ? <span className="soft">{doer ? <><Who id={j.who} you="You" /> did it</> : "Done"}</span> : <>
          <Due job={j} />{!planner && j.who && <span className="soft">{mine ? "You're doing it" : <><Who id={j.who} /> is doing it</>}</span>}
          <NotSeen who={j.who} seen={j.seen} />{!j.who && (j.cant ? <CantLine cant={j.cant} /> : j.leftBy && <span className="soft"><Who id={j.leftBy} /> isn't coming anymore</span>)}</>}</span></button>
        {!j.done && (planner ? <div className="acts"><WhoPick people={trip.people} value={j.who} label={`Who's doing this: ${j.title}`} ask="Who's doing it?" onPick={(who) => give(j, who)} /></div> : !j.who && <Btn kind="small" onClick={() => give(j, me.id)}>I'll do it</Btn>)}
      </li>
    );
  };
  return (
    <>
      <p className="soft">Things somebody has to do. Everyone on the trip can see these.</p>
      <ul className="rows">{list.map(row)}</ul>
      <form className="addrow" onSubmit={(e) => { e.preventDefault(); void add(); }}><Field label="Add a job" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Get firewood" /><Btn kind="dark" type="submit">Add</Btn></form>
      {job && <JobSheet job={job} onClose={() => setOpen(null)} />}
    </>
  );
}

/** One job. Their own is something to do. Anybody else's opens for whoever may change it. */
export function JobSheet({ job: j, onClose }: { job: Job; onClose: () => void }) {
  const { trip, me, planner, act, today, there } = useTrip();
  const may = mayChangeJob(j, me.id, planner), mine = j.who === me.id;
  const [doing, setDoing] = useState<"change" | "cant" | null>(null);
  const others = useOthersPlanning().length > 0, doer = personOf(trip, j.who);
  useSawNews([j.id]);
  useSawJobs(mine && j.seen === false ? [j.id] : []);
  const change = (body: object, said: string) => act("PATCH", `/jobs/${j.id}`, body, said);
  if (doing === "cant") return <CantSheet title="You can't do it?" onClose={() => setDoing(null)} onSay={async (cant) => { if (await change({ who: null, cant }, "Saved")) onClose(); }} />;
  if (doing === "change" || (may && !mine && !j.done)) return <JobForm job={j} onClose={() => (doing ? setDoing(null) : onClose())} onGone={onClose} />;
  const due = jobDue(trip, j, today);
  return (
    <Sheet title={j.title} unsaved={false} onClose={onClose}>
      {(due || j.note) && <div>{due && <p><b>{due}</b></p>}{j.note && <p className="pre">{j.note}</p>}</div>}
      <p className="soft">{j.done ? (doer ? <><Who id={j.who} you="You" /> did it</> : "Done") : mine ? (j.given?.by ? <><Who id={j.given.by} /> gave you this {agoText(j.given.at, there.day)}</> : "You're doing it") : j.who ? <><Who id={j.who} /> is doing it</> : "Nobody is doing it yet"}</p>
      {j.done ? (mine || planner) && <Btn onClick={() => act("PUT", `/jobs/${j.id}/done`, { done: false }, "Saved")}>It isn't done after all</Btn>
        : mine ? <>
          <Btn kind="main" onClick={async () => { if (await act("PUT", `/jobs/${j.id}/done`, { done: true }, "Checked off")) onClose(); }}>I did it</Btn>
          <div className="row"><Btn onClick={() => (others ? setDoing("cant") : change({ who: null }, "Saved").then((ok) => { if (ok) onClose(); }))}>I can't do it</Btn>{may && <Btn onClick={() => setDoing("change")}>Change this job</Btn>}</div></>
          : !j.who && <Btn kind="main" onClick={() => change({ who: me.id }, "It's your job now")}>I'll do it</Btn>}
      {j.done && may && <Remove label="Take this off the list" sure={`Take ${j.title} off the list for everyone?`} onRemove={async () => { if (await act("DELETE", `/jobs/${j.id}`, undefined, "Taken off")) onClose(); }} />}
    </Sheet>
  );
}

/** What it is and when, and for a planner who. A planner can check it off here for somebody who told them. */
function JobForm({ job: j, onClose, onGone }: { job: Job; onClose: () => void; /** It isn't theirs to do anymore, or it's off the list. */ onGone: () => void }) {
  const { trip, me, planner, act, say } = useTrip();
  const [f, setF] = useState({ title: j.title, who: j.who, day: j.day ?? "", at: j.at ?? "", note: j.note });
  const [was, edited] = useOpened(f), [reminding, setReminding] = useState(false);
  const doer = trip.people.find((p) => p.id === j.who);
  const set = (k: "title" | "day" | "at" | "note") => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.title.trim()) return say("Say what needs doing.", true);
    const body = (v: typeof f) => ({ ...v, day: v.day || null, at: (v.day && v.at) || null });
    if (await act("PATCH", `/jobs/${j.id}`, changed(body(was), body(f), [["day", "at"]]), "Saved")) (f.who === was.who ? onClose : onGone)();
  };
  if (reminding && doer) return <RemindSheet person={doer} link={linkFor(doer.token!)} onClose={() => setReminding(false)} />;
  return (
    <Sheet title="Change this job" unsaved={edited} onClose={onClose}>
      <Field label="What needs doing?" maxLength={100} value={f.title} onChange={set("title")} placeholder="e.g. Get firewood" />
      {planner && <div className="field" role="group" aria-label="Who's doing it?"><span className="label">Who's doing it?</span>
        <div className="choice wrap">{trip.people.map((p) => <button type="button" key={p.id} aria-pressed={f.who === p.id} onClick={() => setF({ ...f, who: p.id })}><Who id={p.id} you="Me" /></button>)}<button type="button" aria-pressed={!f.who} onClick={() => setF({ ...f, who: null })}>Nobody yet</button></div>
        {f.who === j.who && <NotSeen who={j.who} seen={j.seen} />}{!f.who && j.cant && <CantLine cant={j.cant} />}</div>}
      {!planner && j.who !== me.id && j.who && <p><Who id={j.who} /> is doing it</p>}
      <Field label="Day" optional type="date" value={f.day} onChange={set("day")} hint={trip.startsOn ? "A day on the trip puts it on that day's plan too." : undefined} />
      {f.day && <Field label="Time" optional type="time" value={f.at} onChange={set("at")} />}
      <Field label="Note" area optional maxLength={600} value={f.note} onChange={set("note")} placeholder="e.g. Ask for two parking spots" />
      <Btn kind="main" onClick={save}>Save</Btn>
      {!edited && doer && planner && doer.id !== me.id && <div className="row">
        <Btn onClick={async () => { if (await act("PUT", `/jobs/${j.id}/done`, { done: true }, "Checked off")) onGone(); }}>{doer.name} did it</Btn>
        {usesApp(doer) && doer.token && <Btn onClick={() => setReminding(true)}>Remind {doer.name}</Btn>}
      </div>}
      {!edited && !planner && !j.who && <div className="row"><Btn onClick={async () => { if (await act("PATCH", `/jobs/${j.id}`, { who: me.id }, "It's your job now")) onGone(); }}>I'll do it</Btn></div>}
      <Remove label="Take this off the list" sure={`Take ${j.title} off the list for everyone?`} onRemove={async () => { if (await act("DELETE", `/jobs/${j.id}`, undefined, "Taken off")) onGone(); }} />
    </Sheet>
  );
}

/** A job in a day's plan. */
export function JobRow({ job: j, state, next, onOpen }: { job: Job; state: string; next: boolean; onOpen: () => void }) {
  return (
    <li className={state}><button type="button" className="line" onClick={onOpen}>
      <span className="dot"><Icon name="check" size={20} /></span>
      <span className="grow"><b className={j.done ? "done" : ""}>{j.title}</b><span className="soft">Your job</span>{next && <span className="tag next">Next</span>}</span>
      {j.at && <time>{timeText(j.at)}</time>}
    </button></li>
  );
}
