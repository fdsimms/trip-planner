import { isTravel } from "../../../shared/flights.ts";
import { useState } from "react";
import { HOWS, type Car, type How, type Item, type Person, type Way } from "../../../shared/types.ts";
import { daysBetween, weekdayText } from "../../../shared/dates.ts";
import { hasLeft, isIdea, isSkipped, spanText, yourDay } from "../../../shared/rules.ts";
import { stillToBook, toBook } from "../../../shared/remind.ts";
import { HOW_NAMES, drivingText, going, legs, mayChangeCar, mayPickDriver, seatsLeft, stillIn } from "../../../shared/travel.ts";
import { driveText, names, nameOf, timeText, useTrip } from "../ctx.ts";
import { bookText, bookerText } from "../Booking.tsx";
import { Face } from "../art.tsx";
import { Btn, Choice, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { changed } from "../../../shared/edits.ts";
import { useOpened } from "../unsaved.ts";
import { ItemForm, ItemSheet } from "./Days.tsx";
import { Legs } from "../Legs.tsx";
import type { Leg } from "../../../shared/legs.ts";

/** Getting there, getting around and getting home. */
import { FlightLines } from "../Flight.tsx";
import { newAbout, useSawNews } from "../NewNews.tsx";
export function Travel() {
  const { trip, me, planner, today, there } = useTrip();
  useSawNews(newAbout(trip, "car", "ride"));
  const [open, setOpen] = useState<string | null>(null);
  const [saying, setSaying] = useState<{ person: string; way: Way } | null>(null);
  const [car, setCar] = useState<string | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  const [leg, setLeg] = useState<Leg | null>(null);
  const [way, setWay] = useState<Way>("there");
  // What's this person's own: what they're in for, or haven't turned down where nothing else is at the same time.
  const planned = trip.items.filter((i) => !isIdea(i) && !isSkipped(i));
  const mine = yourDay(planned, me, trip.people).mine;
  const legsOfMine = mine.filter((i) => isTravel(i.kind));
  const around = planned.filter((i) => i.kind === "drive" || i.kind === "car");
  const unbooked = toBook(mine, there.day).filter((i) => isTravel(i.kind) || i.kind === "car")[0];
  // A copy of the trip kept on this phone from before has neither.
  const cars = trip.cars ?? [];
  const { said, quiet } = legs(trip, way);
  const shown = trip.items.find((i) => i.id === open);
  return (
    <>
      <Head title="Travel" sub="Getting there, around and home"><Btn kind="small" onClick={() => setCar("new")}><Icon name="plus" size={20} />Add a car</Btn></Head>
      {unbooked && <section className="call narrow"><h2>{unbooked.title} isn't booked yet</h2><p>{bookText(unbooked, today)}</p>{unbooked.booker && <p>{bookerText(unbooked, trip)}</p>}{planner && <Btn kind="dark" onClick={() => setOpen(unbooked.id)}>See it, or mark it as booked</Btn>}</section>}
      <div className="split">
        <div className="stack">
          <Legs onOpen={setOpen} onAdd={setLeg} />
          <section><h2>Your way there and home</h2>
            <ul className="rows">
              <MyWay way="there" onClick={() => setSaying({ person: me.id, way: "there" })} />
              {legsOfMine.map((i) => <PlanRow key={i.id} item={i} onClick={() => setOpen(i.id)} />)}
              <MyWay way="home" onClick={() => setSaying({ person: me.id, way: "home" })} />
            </ul>
          </section>
          <section className="stack tight"><h2>{way === "there" ? "Who gets there when" : "Who leaves when"}</h2>
            <Choice value={way} options={[["there", "Getting there"], ["home", "Going home"]]} onChange={setWay} />
            <ul className="rows">
              {said.map((l) => (
                <li key={`${l.day} ${l.at} ${l.how} ${l.planned}`} className="line leg">
                  <Faces people={l.people} />
                  <span className="grow"><b>{names(l.people.map((p) => p.name))}</b><span className="soft">{HOW_NAMES[l.how]}</span>{l.day && <span className="soft">{weekdayText(l.day)}</span>}{l.planned && <span className="soft">From the plan</span>}{l.notes.map((n) => <span key={n.id} className="soft">{l.people.length > 1 ? `${nameOf(trip, n.id)}: ${n.text}` : n.text}</span>)}</span>
                  {l.at && <time>{timeText(l.at)}</time>}
                </li>
              ))}
              {quiet.length > 0 && <li className="line"><Faces people={quiet} /><span className="grow"><b>{names(quiet.map((p) => p.name))}</b><span className="soft">{quiet.length === 1 ? "Hasn't said" : "Haven't said"}</span></span></li>}
            </ul>
            {planner && trip.people.length > 1 && <Btn kind="ghost" onClick={() => setSaying({ person: trip.people.find((p) => p.id !== me.id)!.id, way })}>Say it for someone else</Btn>}
          </section>
        </div>
        <section className="stack tight"><h2>Getting around</h2>
          {!cars.length && !around.length && <p className="soft">No cars or drives yet. Add a car so people can see who's in it.</p>}
          <ul className="rows">
            {cars.map((c) => <CarRow key={c.id} car={c} onChange={() => setCar(c.id)} />)}
            {around.map((i) => <PlanRow key={i.id} item={i} onClick={() => setOpen(i.id)} />)}
          </ul>
          {planner && trip.startsOn && <Btn kind="ghost" onClick={() => setAdding(true)}>Add a flight, train or drive to the plan</Btn>}
        </section>
      </div>
      {shown && <ItemSheet item={shown} onClose={() => setOpen(null)} />}
      {saying && <WaySheet key={`${saying.person} ${saying.way}`} {...saying} onPick={(person) => setSaying({ ...saying, person })} onClose={() => setSaying(null)} />}
      {car && <CarSheet car={cars.find((c) => c.id === car)} onClose={() => setCar(null)} />}
      {leg && <ItemForm day={leg.day} kind="flight" leg={leg} onClose={() => setLeg(null)} />}
      {adding && <ItemForm day={trip.startsOn} kind="flight" onClose={() => setAdding(false)} />}
    </>
  );

  function PlanRow({ item: i, onClick }: { item: Item; onClick: () => void }) {
    return (
      <li><button type="button" className={`line wraps ${i.status}`} onClick={onClick}>
        <span className={`dot ${i.kind}`}><Icon name={i.kind} size={20} /></span>
        <span className="grow"><b>{i.title}</b>{i.day && <span className="soft">{weekdayText(i.day)}</span>}{isTravel(i.kind) ? <FlightLines item={i} leaves /> : i.at && <span className="soft">{timeText(i.at)}{i.until && !i.lastDay ? ` to ${timeText(i.until)}` : ""}</span>}{i.lastDay && <span className="soft">{spanText(i, i.day!)}</span>}{i.driveMinutes ? <span className="soft">{driveText(i.driveMinutes)} of driving</span> : null}{i.confirmation && <span className="soft">Confirmation {i.confirmation}</span>}</span>
        {stillToBook(i, there.day) && <span className="tag no">To book</span>}
      </button></li>
    );
  }
}

const Faces = ({ people, size = 36 }: { people: Person[]; size?: number }) => <span className="faces">{people.map((p) => <Face key={p.id} person={p} size={size} />)}</span>;

function MyWay({ way, onClick }: { way: Way; onClick: () => void }) {
  const { trip, me } = useTrip();
  const t = going(trip, me, way);
  return (
    <li><button type="button" className="line wraps" onClick={onClick}>
      <span className="dot"><Icon name="travel" size={20} /></span>
      <span className="grow"><b>{way === "there" ? "Getting there" : "Going home"}</b>
        {t ? <><span className="soft">{HOW_NAMES[t.how]}</span>{t.day && <span className="soft">{weekdayText(t.day)}</span>}{t.at && <span className="soft">{timeText(t.at)}</span>}{t.note && <span className="soft">{t.note}</span>}{t.from && <span className="soft">From {t.from.title} on the plan</span>}</> : <span className="soft">You haven't said</span>}
      </span>
      <span className="see">{t ? "Change" : "Say how"}</span>
    </button></li>
  );
}

function WaySheet({ person, way, onPick, onClose }: { person: string; way: Way; onPick: (person: string) => void; onClose: () => void }) {
  const { trip, me, act } = useTrip();
  const p = trip.people.find((x) => x.id === person) ?? me;
  const t = going(trip, p, way);
  const stored = (way === "there" ? (p.arrives ?? trip.startsOn) : (p.leaves ?? trip.endsOn)) ?? "";
  const theirDay = t?.day ?? stored;
  const [f, setF] = useState({ how: t?.how ?? ("" as How | ""), day: theirDay, at: t?.at ?? "", note: t?.note ?? "" });
  const [was, edited] = useOpened(f);
  const save = async (how: How | null) => {
    // The day is only sent when it's changed, so saying how doesn't undo one set since. One read off an overnight flight was never saved, so it's sent too.
    const day = how && (f.day !== was.day || (t?.from && t.day !== stored)) ? { day: f.day } : {};
    if (await act("PUT", `/travel/${p.id}`, { way, how, at: f.at, note: f.note, ...day, was: { way, how: was.how, at: was.at, note: was.note } }, "Saved")) onClose();
  };
  const what = way === "there" ? "Getting there" : "Going home";
  return (
    <Sheet title={p.id === me.id ? what : `${what}: ${p.name}`} unsaved={edited} onClose={onClose}>
      {p.id !== me.id && <label className="field"><span className="label">Who</span><select value={p.id} onChange={(e) => onPick(e.target.value)}>{trip.people.filter((x) => x.id !== me.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
      <Choice label="How?" value={f.how} options={HOWS.map((h) => [h, HOW_NAMES[h]] as const)} onChange={(how) => setF({ ...f, how })} />
      {trip.startsOn && trip.endsOn && <label className="field"><span className="label">{way === "there" ? "Which day do you get there?" : "Which day do you leave?"}</span><select value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}>{daysBetween(trip.startsOn, trip.endsOn).map((d) => <option key={d} value={d}>{weekdayText(d)}</option>)}</select></label>}
      <Field label={way === "there" ? "What time do you get there?" : "What time do you leave?"} optional type="time" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} />
      <Field label="Note" optional maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. AC 123" />
      <Btn kind="main" disabled={!f.how} onClick={() => save(f.how || null)}>Save</Btn>
      {t && !t.from && <Btn kind="ghost" onClick={() => save(null)}>Take this back</Btn>}
    </Sheet>
  );
}

function CarRow({ car, onChange }: { car: Car; onChange: () => void }) {
  const { trip, me, planner, act, there } = useTrip();
  const inIt = stillIn(car, trip.people, there.day).map((id) => trip.people.find((p) => p.id === id)).filter((p) => !!p);
  const left = seatsLeft(car, trip.people, there.day);
  const riding = car.riders.includes(me.id);
  return (
    <li className="stack tight">
      <div className="line"><span className="dot car"><Icon name="car" size={20} /></span>
        <span className="grow"><b>{car.title}</b><span className="soft">{drivingText(car, trip.people, there.day)}</span>{car.note && <span className="soft">{car.note}</span>}<span className="soft">{left ? `${left} ${left === 1 ? "seat" : "seats"} open` : "Full"}</span></span>
      </div>
      {inIt.length > 0 && <div className="row"><Faces people={inIt} size={28} /><span className="soft">{names(inIt.map((p) => p.name))}</span></div>}
      <div className="row">
        {car.driver !== me.id && !hasLeft(me, there.day) && (riding || left > 0) && <Btn kind="small" onClick={() => act("PUT", `/cars/${car.id}/riding`, { riding: !riding })}>{riding ? "Get out" : "Get in"}</Btn>}
        {mayChangeCar(car, me.id, planner) && <Btn kind="ghost" onClick={onChange}>Change this car</Btn>}
      </div>
    </li>
  );
}

function CarSheet({ car, onClose }: { car?: Car; onClose: () => void }) {
  const { trip, me, planner, act, there } = useTrip();
  const [f, setF] = useState({ title: car?.title ?? "", driver: car?.driver ?? "", seats: car ? String(car.seats) : "", note: car?.note ?? "" });
  const was = car?.driver ?? null;
  // Someone who has gone home isn't offered a seat. The driver it has is still shown.
  const here = trip.people.filter((p) => !hasLeft(p, there.day));
  const drivers = trip.people.filter((p) => mayPickDriver(was, p.id, me.id, planner) && (p.id === was || here.includes(p)));
  const body = { ...f, driver: f.driver || null, seats: f.seats ? Number(f.seats) : null };
  const [opened, edited] = useOpened(body);
  const save = async () => {
    if (await act(car ? "PATCH" : "POST", car ? `/cars/${car.id}` : "/cars", car ? changed(opened, body) : body, car ? "Saved" : "Added")) onClose();
  };
  return (
    <Sheet title={car ? "Change this car" : "Add a car"} unsaved={edited} onClose={onClose}>
      <Field label="What should it be called?" maxLength={60} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. The rental van" />
      <label className="field"><span className="label">Driver</span><select value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })}>
        {mayPickDriver(was, null, me.id, planner) && <option value="">Nobody yet</option>}
        {drivers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <Field label="Seats, counting the driver's" inputMode="numeric" value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 5" />
      <Field label="Note" optional maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Pick up at the airport at 1:15" />
      {planner && car && <div className="field" role="group" aria-label="Who's in it"><span className="label">Who's in it</span><div className="choice">{here.filter((p) => p.id !== car.driver).map((p) => {
        const riding = car.riders.includes(p.id);
        return <button type="button" key={p.id} aria-pressed={riding} onClick={() => act("PUT", `/cars/${car.id}/riding`, { person: p.id, riding: !riding })}>{p.name}</button>;
      })}</div></div>}
      <Btn kind="main" onClick={save}>{car ? "Save" : "Add"}</Btn>
      {car && <Remove label="Delete this car" sure={`Delete "${car.title}" for everyone?`} onRemove={async () => { if (await act("DELETE", `/cars/${car.id}`, undefined, "Deleted")) onClose(); }} />}
    </Sheet>
  );
}
