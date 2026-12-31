import { Who, Whos } from "./Who.tsx";
import { useState } from "react";
import type { Item } from "../../shared/types.ts";
import { dayText, timeText, weekdayText } from "../../shared/dates.ts";
import { isTaxi } from "../../shared/flights.ts";
import { toBook } from "../../shared/remind.ts";
import { nameOf, useTrip } from "./ctx.ts";
import { BookerPick } from "./BookerPick.tsx";
import { Btn, Field, Icon } from "./ui.tsx";
import { ItemSheet } from "./screens/Days.tsx";
import { InDundundun } from "./Todos.tsx";
import { iconOf } from "../../shared/activities.ts";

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
  // One that has just been booked from here is still open.
  if (!list.length && !shown) return null;
  return (
    <section><h2>Still to book</h2>
      <ul className="rows">{list.map((i) => (
        <li key={i.id} className="line"><button type="button" className="line grow" onClick={() => setOpen(i.id)}><span className={`dot ${i.kind}`}><Icon name={iconOf(i)} size={20} /></span>
          <span className="grow"><b>{i.title}</b>{isTaxi(i.kind) && trip.people.length > 1 && <Whos ids={i.in} you="You" className="soft" />}{tomorrow ? i.at && <span className="soft">Tomorrow at {timeText(i.at)}</span> : <span className={i.bookBy && i.bookBy < today ? "tag no" : "soft"}>{bookText(i, today)}</span>}</span></button>{planner && !isTaxi(i.kind) && <BookerPick item={i} />}</li>
      ))}</ul>
      {shown && <ItemSheet item={shown} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** In the sheet of something not booked yet. Everyone sees that it isn't, and a planner can say it is. */
export function BookIt({ item }: { item: Item }) {
  const { planner, today, act } = useTrip();
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState("");
  return (
    <div className="note off"><p><b>{bookText(item, today)}</b></p>
      {item.booker && <p><Booker item={item} /></p>}
      <InDundundun itemId={item.id} />
      {planner && (asking ? <><Field label="Confirmation number" optional value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. AB12CD" /><Btn kind="dark" onClick={() => act("PATCH", `/items/${item.id}`, { book: false, bookBy: null, confirmation: code }, "Marked as booked")}>Save</Btn></> : <Btn kind="dark" onClick={() => setAsking(true)}>I've booked it</Btn>)}
    </div>
  );
}
