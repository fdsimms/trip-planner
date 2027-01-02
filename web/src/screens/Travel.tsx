import { Who } from "../Who.tsx";
import { Face } from "../art.tsx";
import { useState } from "react";
import { HOWS, type Car, type How, type Way } from "../../../shared/types.ts";
import { daysBetween, weekdayText } from "../../../shared/dates.ts";
import { changed } from "../../../shared/edits.ts";
import type { Leg } from "../../../shared/legs.ts";
import { travelParts } from "../../../shared/rides.ts";
import { hasLeft } from "../../../shared/rules.ts";
import { HOW_NAMES, drivingText, going, mayChangeCar, mayPickDriver, seatsLeft, stillIn } from "../../../shared/travel.ts";
import { useTrip } from "../ctx.ts";
import { HomeRow } from "../LeavingFrom.tsx";
import { LeftOut } from "../LookingBar.tsx";
import { newAbout, useSawNews } from "../NewNews.tsx";
import { Part, RideRow, Riders } from "../Rides.tsx";
import { RideForm } from "../RideSheet.tsx";
import { Btn, Choice, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { useOpened } from "../unsaved.ts";
import { ItemForm, ItemSheet } from "./Days.tsx";

/** Getting there, between the stops, home, and the cars, in the order it happens, with each thing once (the owner's choice, 30 December 2026, over a tab
 *  each for yours, everyone's and cars, and over keeping "Your way there and home" and "Who gets there when" apart). What goes where is `travelParts`. */
export function Travel() {
  const { trip, me, planner } = useTrip();
  useSawNews(newAbout(trip, "car", "ride"));
  const [open, setOpen] = useState<string | null>(null);
  const [saying, setSaying] = useState<{ person: string; way: Way } | null>(null);
  const [car, setCar] = useState<string | "new" | null>(null);
  const [adding, setAdding] = useState<"which" | "ride" | { day: string; leg?: Leg } | null>(null);
  // A copy of the trip kept on this phone from before has none.
  const cars = trip.cars ?? [];
  const { parts, around } = travelParts(trip, me.id);
  const shown = trip.items.find((i) => i.id === open);
  // A ride needs a day to be on. Before there are dates, that's one of the draft's.
  const some = !!trip.startsOn || (trip.draftDays ?? 0) > 0;
  // Only a planner adds a flight, and only once there are dates.
  const flights = planner && !!trip.startsOn;
  const list = parts.map((p) => <Part key={p.key} part={p} onOpen={setOpen} onSay={(person, way) => setSaying({ person, way })} onAdd={() => setAdding({ day: p.leg!.day, leg: p.leg })} />);
  return (
    <>
      <Head title="Travel" />
      <div className="split">
        {list.length > 0 && <div className="stack">{list}</div>}
        <section><h2>Getting around</h2>
          <LeftOut what="starting place, and when to leave it, are" />
          <ul className="rows">
            <HomeRow />
            {around.map((r) => <RideRow key={r.key} ride={r} day={null} onOpen={setOpen} onSay={() => {}} />)}
            {cars.map((c) => <CarRow key={c.id} car={c} onChange={() => setCar(c.id)} />)}
            <li><a className="line" href={`#/t/${trip.id}/taxis`}><span className="dot taxi"><Icon name="taxi" size={20} /></span><span className="grow"><b>Taxis and rideshares</b><span className="soft">Which apps to use</span></span><Icon name="next" /></a></li>
          </ul>
          {/* Under the list as a link, not a button beside the title (the owner's pick, 2 January 2027, over that and over a last row of the list). */}
          <Btn kind="ghost" onClick={() => (some ? setAdding("which") : setCar("new"))}>{!some ? "Add a car" : flights ? "Add a flight, ride or car" : "Add a ride or car"}</Btn>
        </section>
      </div>
      {shown && <ItemSheet item={shown} onClose={() => setOpen(null)} />}
      {saying && <WaySheet key={`${saying.person} ${saying.way}`} {...saying} onPick={(person) => setSaying({ ...saying, person })} onClose={() => setSaying(null)} />}
      {adding === "which" && <Sheet title="What do you want to add?" unsaved={false} onClose={() => setAdding(null)}>
        <div className="stack tight">
          {flights && <Btn onClick={() => setAdding({ day: trip.startsOn! })}>A flight, train or drive</Btn>}
          <Btn onClick={() => setAdding("ride")}>A taxi or rideshare</Btn>
          <Btn onClick={() => { setAdding(null); setCar("new"); }}>A car people can ride in</Btn>
        </div>
      </Sheet>}
      {adding === "ride" && <RideForm onClose={() => setAdding(null)} />}
      {adding && typeof adding !== "string" && <ItemForm day={adding.day} kind="flight" leg={adding.leg} onClose={() => setAdding(null)} />}
      {car && <CarSheet car={cars.find((c) => c.id === car)} onClose={() => setCar(null)} />}
    </>
  );
}

function WaySheet({ person, way, onPick, onClose }: { person: string; way: Way; onPick: (person: string) => void; onClose: () => void }) {
  const { trip, me, planner, act } = useTrip();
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
      {planner && trip.people.length > 1 && <label className="field"><span className="label">Who</span><select value={p.id} onChange={(e) => onPick(e.target.value)}>{trip.people.map((x) => <option key={x.id} value={x.id}>{x.id === me.id ? "You" : x.name}</option>)}</select></label>}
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
  const driver = trip.people.find((p) => p.id === car.driver);
  const riding = car.riders.includes(me.id);
  return (
    <li className="line"><span className="dot car"><Icon name="car" size={20} /></span>
      <span className="grow"><b>{car.title}</b><span className="soft"><span className="who1">{driver && <Face person={driver} size={22} />}<span>{drivingText(car, trip.people, there.day)}</span></span></span>{car.note && <span className="soft">{car.note}</span>}<span className="soft">{left ? `${left} ${left === 1 ? "seat" : "seats"} open` : "Full"}</span>
        {inIt.length > 0 && <Riders people={inIt} />}
        {mayChangeCar(car, me.id, planner) && <span className="block"><Btn kind="ghost small" onClick={onChange}>Change this car</Btn></span>}
      </span>
      {car.driver !== me.id && !hasLeft(me, there.day) && (riding || left > 0) && <Btn kind="small" onClick={() => act("PUT", `/cars/${car.id}/riding`, { riding: !riding })}>{riding ? "Get out" : "Get in"}</Btn>}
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
        return <button type="button" key={p.id} aria-pressed={riding} onClick={() => act("PUT", `/cars/${car.id}/riding`, { person: p.id, riding: !riding })}><Who id={p.id} /></button>;
      })}</div></div>}
      <Btn kind="main" onClick={save}>{car ? "Save" : "Add"}</Btn>
      {car && <Remove label="Delete this car" sure={`Delete "${car.title}" for everyone?`} onRemove={async () => { if (await act("DELETE", `/cars/${car.id}`, undefined, "Deleted")) onClose(); }} />}
    </Sheet>
  );
}
