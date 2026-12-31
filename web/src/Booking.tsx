import { Who, Whos } from "./Who.tsx";
import { useState } from "react";
import type { Item } from "../../shared/types.ts";
import { dayText, timeText, weekdayText } from "../../shared/dates.ts";
import { isTaxi } from "../../shared/flights.ts";
import { toBook } from "../../shared/remind.ts";
import { nameOf, useTrip } from "./ctx.ts";
import { isAsked } from "../../shared/asked.ts";
import { CantLine, CantSheet, useOthersPlanning } from "./Cant.tsx";
import { NotSeen, useSawJobs } from "./Jobs.tsx";
import { WhoPick } from "./WhoPick.tsx";
import { useUnsaved } from "./unsaved.ts";
import { Btn, Field, Icon } from "./ui.tsx";
import { ItemSheet } from "./screens/Days.tsx";
import { InDundundun } from "./Todos.tsx";
import { iconOf } from "../../shared/activities.ts";
import { CallLink, PlaceNumber } from "./Calling.tsx";

export const bookText = (i: Item, today: string) => (!i.bookBy ? "Still to book" : i.bookBy < today ? `Should have been booked by ${dayText(i.bookBy)}` : i.bookBy === today ? "Book it today" : `Book by ${dayText(i.bookBy)}`);

/** Who's booking it, or "" when nobody is down to. */
export const bookerText = (i: Item, trip: Parameters<typeof nameOf>[0] & { me: string }) => (!i.booker ? "" : i.booker === trip.me ? "You're booking it" : `${nameOf(trip, i.booker)} is booking it`);
/** The same on a screen, with the booker's circle. */
export function Booker({ item }: { item: Item }) {
  const { trip } = useTrip();
  return item.booker && item.booker !== trip.me ? <><Who id={item.booker} /> is booking it</> : <>{bookerText(item, trip)}</>;
}

/** On a planner's Home: what's left to book, soonest first. */
export function StillToBook({ but }: { /** A day that has its own list, above. */ but?: string }) {
  const { trip, planner, today } = useTrip();
  const list = toBook(trip.items, today).filter((i) => !but || i.day !== but);
  return planner ? <BookList list={list} /> : null;
}
/** `tomorrow` is a list of only that day, where the time says more than the day it had to be booked by. */
export function BookList({ list, tomorrow }: { list: Item[]; tomorrow?: boolean }) {
  const { trip, planner, today } = useTrip();
  const [open, setOpen] = useState<string | null>(null);
  const shown = trip.items.find((i) => i.id === open);
  useSawJobs(list.filter((i) => i.booker === trip.me && i.bookerSeen === false).map((i) => i.id));
  // One that has just been booked from here is still open.
  if (!list.length && !shown) return null;
  return (
    <section><h2>Still to book</h2>
      <ul className="rows">{list.map((i) => (
        <li key={i.id} className="line"><button type="button" className="line grow" onClick={() => setOpen(i.id)}><span className={`dot ${i.kind}`}><Icon name={iconOf(i)} size={20} /></span>
          <span className="grow"><b>{i.title}</b>{isTaxi(i.kind) && trip.people.length > 1 && <Whos ids={i.in} you="You" className="soft" />}{tomorrow ? i.at && <span className="soft">Tomorrow at {timeText(i.at)}</span> : <span className={i.bookBy && i.bookBy < today ? "tag no" : "soft"}>{bookText(i, today)}</span>}<NotSeen who={i.booker} seen={i.bookerSeen} />{!i.booker && i.cant && <CantLine cant={i.cant} />}</span></button>{planner && !isTaxi(i.kind) && <BookerPick item={i} />}</li>
      ))}</ul>
      {shown && <ItemSheet item={shown} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Who's going to book something. It can be anyone but a child (the owner's choice, 31 December 2026, over only planners), and planners say who. */
function BookerPick({ item }: { item: Item }) {
  const { trip, act } = useTrip();
  return <WhoPick people={trip.people.filter(isAsked)} value={item.booker} label={`Who's booking ${item.title}`} ask="Who's booking it?" onPick={(person) => act("PUT", `/items/${item.id}/booker`, { person })} />;
}

/** In the sheet of something not booked yet. Everyone sees that it isn't. Whoever is booking it can say that it is, or that they can't, and so can a planner. */
export function BookIt({ item, onCant }: { item: Item; /** They've pressed "I can't book it", and somebody would hear it. */ onCant: () => void }) {
  const { trip, planner, today, act } = useTrip();
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState("");
  const mine = item.booker === trip.me, others = useOthersPlanning().length > 0;
  // Calling comes first when there's a number, and saying that it's booked after.
  const calls = !!item.phone && (mine || planner), after = calls && !asking ? "" : "dark";
  useSawJobs(mine && item.bookerSeen === false ? [item.id] : []);
  useUnsaved(!!code.trim());
  return (
    <div className="note off"><p><b>{bookText(item, today)}</b></p>
      {mine ? <p>You're booking it</p> : planner ? <div className="pickrow"><span>Who's booking it?</span><BookerPick item={item} /></div> : item.booker && <p><Booker item={item} /></p>}
      <NotSeen who={item.booker} seen={item.bookerSeen} />
      {!item.booker && item.cant && <CantLine cant={item.cant} />}
      <InDundundun itemId={item.id} />
      {calls && <><PlaceNumber phone={item.phone!} /><div className="row"><CallLink phone={item.phone!} name={item.title} kind={asking ? "" : "dark"} />{!mine && !asking && <Btn onClick={() => setAsking(true)}>I booked it</Btn>}</div></>}
      {mine || (planner && asking) ? <><Field label="Confirmation number" optional maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. AB12CD" />
        <div className="row"><Btn kind={after} onClick={() => act("PUT", `/items/${item.id}/booked`, { confirmation: code }, "Marked as booked")}>{mine ? "I booked it" : "Save"}</Btn>
          {mine && <Btn onClick={() => (others ? onCant() : act("PUT", `/items/${item.id}/booker`, { person: null }, "Saved"))}>I can't book it</Btn>}</div></> : planner && !calls && <Btn kind="dark" onClick={() => setAsking(true)}>I booked it</Btn>}
    </div>
  );
}
/** The same, for the sheet it's in to show in its place. */
export function CantBook({ item, onClose }: { item: Item; onClose: () => void }) {
  const { act } = useTrip();
  return <CantSheet title="You can't book it?" onClose={onClose} onSay={async (cant) => { if (await act("PUT", `/items/${item.id}/booker`, { person: null, cant }, "Saved")) onClose(); }} />;
}
