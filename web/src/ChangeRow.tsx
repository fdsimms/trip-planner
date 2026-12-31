import type { Change } from "../../shared/changes.ts";
import { agoText, byLine, type Words, wordsOf } from "../../shared/changeWords.ts";
import { type News, problemLine } from "../../shared/news.ts";
import type { TripView } from "../../shared/types.ts";
import { Face } from "./art.tsx";
import { api } from "./api.ts";
import { nameOf, personOf, useTrip } from "./ctx.ts";
import { Icon } from "./ui.tsx";

/** A line in the list of what's new: something that changed, or for a planner, somebody's answer. */
export type Entry = { key: string; at: string } & ({ change: Change; words: Words } | { news: News });
/** What looking at an answer counts as having looked at. */
export const thingOf = (n: News): string => (n.kind === "stay" ? n.stayId : "dates");

/** Both in one list, newest first. */
export function entriesOf(trip: TripView, changes: Change[], news: News[], today: string): Entry[] {
  const changed = changes.flatMap((change): Entry[] => { const words = wordsOf(change, trip, today); return words ? [{ key: `${change.what} ${change.id} ${change.who ?? ""}`, at: change.at, change, words }] : []; });
  const answered = news.map((n): Entry => ({ key: `answer ${n.personId} ${thingOf(n)} ${n.kind === "stay" ? n.part : ""}`, at: n.at, news: n }));
  // Changes come sorted, with what caused the others first, and sorting keeps that.
  return [...changed, ...answered].sort((a, b) => b.at.localeCompare(a.at));
}

/** `when` says which day it was, which the What changed page has as a heading. `onItem` opens something on the plan. */
export function ChangeRow({ entry, when = false, onItem }: { entry: Entry; when?: boolean; onItem: (id: string) => void }) {
  const { trip, there } = useTrip();
  return <li>{"news" in entry ? <Answered news={entry.news} /> : <Changed change={entry.change} words={entry.words} ago={when ? ` ${agoText(entry.at, there.day)}` : ""} trip={trip} onItem={onItem} />}</li>;
}

function Answered({ news: n }: { news: News }) {
  const { trip } = useTrip();
  const person = personOf(trip, n.personId), name = nameOf(trip, n.personId);
  return (
    <a className="line" href={`#/t/${trip.id}/${n.kind === "stay" ? `house/${n.stayId}` : "dates"}`}>
      {person && <Face person={person} />}
      <span className="grow"><b>{n.kind === "stay" ? problemLine(name, n.part, n.answer, trip.stays.find((s) => s.id === n.stayId)?.kind ?? "unknown") : `${name} answered about the dates`}</b>
        <span className="soft">{n.kind === "stay" ? trip.stays.find((s) => s.id === n.stayId)?.title : `${n.works} of ${n.total} work`}</span>
        {n.by && <span className="soft">{nameOf(trip, n.by)} answered for {name}</span>}
        {n.kind === "stay" && n.note && <span className="soft">“{n.note}”</span>}</span>
      <Icon name="next" />
    </a>
  );
}

function Changed({ change: c, words: w, ago, trip, onItem }: { change: Change; words: Words; ago: string; trip: TripView; onItem: (id: string) => void }) {
  const { take } = useTrip();
  const by = personOf(trip, c.by);
  // A ticket is opened from what it's on.
  const on = c.what === "ticket" ? (c.after ?? c.before) : null, item = c.what === "item" || c.what === "booking" ? c.id : on?.item;
  const here = item ? trip.items.some((i) => i.id === item) : on ? trip.stays.some((s) => s.id === on.stay) : c.what === "stay" || c.what === "room" ? trip.stays.some((s) => s.id === c.id) : c.what === "job" ? !!trip.jobs?.some((j) => j.id === c.id) : true;
  const page = { item: "days", booking: "days", job: here ? `packing/jobs/${c.id}` : "packing/jobs", stay: here ? `house/${c.id}` : "houses", room: here ? `house/${c.id}` : "houses", car: "travel", ride: "travel", cost: "costs", purse: "costs", dates: "dates", person: "people", phone: "you/phone", pet: "people", ticket: on?.stay ? (here ? `house/${on.stay}` : "houses") : "days" }[c.what];
  const line = <>{by && <Face person={by} />}<span className="grow"><b>{w.title}</b>{w.lines.map((l) => <span key={l} className="soft">{l}</span>)}<span className="soft">{byLine(c, w.did, trip)}{ago}</span></span><Icon name="next" /></>;
  if (item && here) return <button type="button" className="line" onClick={() => onItem(item)}>{line}</button>;
  // Whatever still has a page or a sheet of its own says by itself that it's been looked at.
  const gone = () => { if (!here) api<TripView>("PUT", `/trips/${trip.id}/news/seen`, { thing: c.id, upTo: c.at }).then(take, () => {}); };
  return <a className="line" href={`#/t/${trip.id}/${page}`} onClick={gone}>{line}</a>;
}
