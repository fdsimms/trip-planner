import { useState } from "react";
import { nameOf, useTrip } from "../ctx.ts";
import { Btn, Head, Icon, Nothing } from "../ui.tsx";
import { DaysSwitch } from "../DaysSwitch.tsx";
import { bookText, bookerText } from "../Booking.tsx";
import { isIdea } from "../../../shared/rules.ts";
import { Coming, ItemForm, ItemSheet } from "./Days.tsx";

/** What people would like to do. The ones most people are in for come first. */
export function Ideas() {
  const { trip, planner, today } = useTrip();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const ideas = trip.items.filter(isIdea).sort((a, b) => b.in.length - b.out.length - (a.in.length - a.out.length));
  const shown = trip.items.find((i) => i.id === open);
  return (
    <>
      <Head title="Days" sub="Things to do and places to eat"><Btn kind="small dark" onClick={() => setAdding(true)}><Icon name="plus" size={20} />Add</Btn></Head>
      <DaysSwitch on="ideas" />
      {!ideas.length && <Nothing title="What would you like to do?"><p>Add anything. Nobody has to do all of it, and it's fine to split up for an afternoon.</p><Btn kind="main" onClick={() => setAdding(true)}>Add an idea</Btn></Nothing>}
      <ul className="cards">
        {ideas.map((i) => (
          <li key={i.id} className="card stack tight">
            <button type="button" className="line" onClick={() => setOpen(i.id)}><span className={`dot ${i.kind}`}><Icon name={i.kind} size={20} /></span><span className="grow"><b>{i.title}</b>{i.place && <span className="soft">{i.place}</span>}<span className="soft">{nameOf(trip, i.addedBy)}'s idea</span></span><Icon name="next" /></button>
            {(i.book || i.booker) && <div>
              {i.book && <p><span className="tag no">{bookText(i, today)}</span></p>}
              {i.booker && <p className="soft">{bookerText(i, trip)}</p>}
            </div>}
            <Coming item={i} />
          </li>
        ))}
      </ul>
      {planner && (trip.startsOn || trip.draftDays > 0) && ideas.length > 0 && <p className="soft">Open one to put it on a day.</p>}
      {adding && <ItemForm day={null} onClose={() => setAdding(false)} />}
      {shown && <ItemSheet item={shown} onClose={() => setOpen(null)} />}
    </>
  );
}
