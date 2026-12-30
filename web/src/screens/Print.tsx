import { Fragment } from "react";
import { StopHeading } from "../Stops.tsx";
import { useState, type ReactNode } from "react";
import type { Item, PackItem, Person, Travel, TripView } from "../../../shared/types.ts";
import { addDays, daysBetween, weekdayText, zoneCity } from "../../../shared/dates.ts";
import { aboardDuring, needsBooking, nowhereToSleep, stayOn, thereOn, yourDay, landingsOn, continuingOn, spanText } from "../../../shared/rules.ts";
import { arrivesWord, duringText, endsAfter, isTravel } from "../../../shared/flights.ts";
import { FlightLines } from "../Flight.tsx";
import { datesText, driveText, go, names, nameOf, timeText, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Nothing } from "../ui.tsx";
import { STATUS_NAMES } from "../../../shared/types.ts";
import { going, HOW_NAMES, legs } from "../../../shared/travel.ts";
import { isFirm } from "../Status.tsx";
import { bookerText } from "../Booking.tsx";

/** Who somebody without the app can call. It's a planner's own number most of the time, so it isn't sent anywhere. */
const keptCall = (trip: string) => { try { return localStorage.getItem(`call:${trip}`) ?? ""; } catch { return ""; } };
const keepCall = (trip: string, text: string) => { try { localStorage.setItem(`call:${trip}`, text); } catch { /* It's still on this sheet. */ } };

/** The plan or the lists on paper. What's above the sheet isn't printed. `what` is "lists", or whose plan it is, for a planner. */
export function Print({ what }: { what?: string }) {
  const { trip, me, planner } = useTrip();
  const lists = what === "lists";
  const who = (planner && trip.people.find((p) => p.id === what)) || me;
  const [large, setLarge] = useState(false);
  const [call, setCall] = useState(() => keptCall(trip.id));
  const [short, setShort] = useState(false);
  // The owner's choice, 29 December 2026: asked for each time and off until ticked, over always or never printing them.
  const [codes, setCodes] = useState(false);
  // Without dates it's the draft that gets printed, by day number.
  const draft = !lists && !trip.startsOn;
  const back = `#/t/${trip.id}/${lists ? "packing" : who !== me ? "people" : draft ? "draft" : "days"}`;
  // A copy kept on this phone from before doesn't say how many days there are.
  if (draft && !trip.draftDays) return <><Head title="Print" back={back} /><Nothing title="There's no plan to print yet"><p>Nothing is drafted and the trip has no dates.</p></Nothing></>;
  return (
    <>
      <div className="stack narrow noprint">
        <Head title="Print" back={back} />
        {!lists && planner && trip.people.length > 1 && <label className="field"><span className="label">Whose plan?</span><select value={who.id} onChange={(e) => go(`/t/${trip.id}/print/${e.target.value}`)}>{trip.people.map((p) => <option key={p.id} value={p.id}>{p.id === me.id ? "Mine" : p.name}</option>)}</select></label>}
        {!lists && <Choice value={short ? "short" : "full"} options={[["full", "Full"], ["short", "Short"]]} onChange={(v) => setShort(v === "short")} />}
        {!lists && !short && <label className="tick"><input type="checkbox" checked={codes} onChange={(e) => setCodes(e.target.checked)} /><span>{draft ? "Include confirmation numbers" : <>Include door codes, arrival notes and confirmation numbers<span className="soft block">Arrival notes can have Wi-Fi passwords.</span></>}</span></label>}
        <Choice label="Text size" value={large ? "large" : "regular"} options={[["regular", "Regular"], ["large", "Large"]]} onChange={(v) => setLarge(v === "large")} />
        {!lists && who !== me && <Field label="Who can they call?" optional maxLength={80} value={call} onChange={(e) => { setCall(e.target.value); keepCall(trip.id, e.target.value); }} placeholder="e.g. Sam, 555-0100" hint="Printed at the top. It's only kept on this device." />}
        <Btn kind="main" onClick={() => window.print()}>Print</Btn>
      </div>
      <article className={`paper narrow ${large ? "large" : ""}`}>{lists ? <Lists /> : <Plan who={who} short={short} codes={codes && !short} call={who !== me ? call.trim() : ""} />}</article>
    </>
  );
}

const Title = ({ title, sub }: { title: string; sub: ReactNode }) => <header><h1>{title}</h1><p className="soft">{sub}</p></header>;

const Row = ({ time, name, children }: { time?: string; name: string; children?: ReactNode }) => (
  <li><span className="clock">{time}</span><div><b>{name}</b>{children}</div></li>
);

/** How someone gets there or home, as they said, when it isn't already on the plan. */
function theirWay(trip: TripView, who: Person, way: Travel["way"], day: string) {
  const g = going(trip, who, way);
  if (!g || g.from || g.day !== day) return null;
  const car = g.how === "ride" || g.how === "drive" ? trip.cars?.find((c) => c.driver === who.id || c.riders.includes(who.id)) : undefined;
  const how = car?.driver && car.driver !== who.id ? `Riding with ${nameOf(trip, car.driver)}` : HOW_NAMES[g.how];
  return { at: g.at, row: <Row key={way} time={g.at ? timeText(g.at) : ""} name={way === "there" ? "You get there" : "You leave for home"}><span className="block">{how}</span>{g.note && <span className="block">{g.note}</span>}</Row> };
}

function Plan({ who, short, codes, call }: { who: Person; short: boolean; codes: boolean; call: string }) {
  const { trip: all, me: reader } = useTrip();
  // Somebody else's says what they'd see in the app, so a place only planners see isn't on it.
  const trip = who === reader ? all : { ...all, stays: all.stays.filter((s) => s.shown) }, me = who;
  const aboard = (i: Item) => aboardDuring(trip.items, me, trip.people, i);
  const row = (i: Item) => (
    <Row key={i.id} time={i.at ? timeText(i.at) : ""} name={i.title}>
      {!isFirm(i) && <span className="block">{STATUS_NAMES[i.status]}</span>}
      {aboard(i) && <span className="block">{duringText(aboard(i)!.kind)}</span>}
      {needsBooking(i) && <span className="block">Still to book</span>}
      {needsBooking(i) && i.booker && <span className="block">{bookerText(i, trip)}</span>}
      {i.lastDay && <span className="block">{spanText(i, i.day!)}</span>}
      {!short && <>
        {isTravel(i.kind) ? <FlightLines item={i} block /> : i.until && <span className="block">Until {timeText(i.until)}{endsAfter(i) ? " the next day" : ""}</span>}
        {i.place && <span className="block">{i.place}</span>}
        {!!i.driveMinutes && <span className="block">{driveText(i.driveMinutes)} of driving</span>}
        {i.note && <span className="block pre">{i.note}</span>}
        {codes && i.confirmation && <span className="block">Confirmation: {i.confirmation}</span>}
      </>}
    </Row>
  );
  const [first, last] = [trip.startsOn, trip.endsOn];
  // Dates when there are some, and otherwise the draft's days, which have nowhere to sleep yet.
  const days = first && last
    ? daysBetween(first, last).map((day) => {
      const tonight = day < last ? stayOn(trip.stays, day, me) : undefined;
      return { key: day, title: weekdayText(day), on: (i: Item) => i.day === day, tonight, arriving: !!tonight && (day === first || stayOn(trip.stays, addDays(day, -1), me) !== tonight),
        // What the Days tab says to someone who isn't there the whole trip.
        away: thereOn(me, day) ? "" : me.arrives && day < me.arrives ? "You're not there yet" : "You've left",
        zone: trip.timeChanges?.find((c) => c.from === day)?.zone, moment: day === me.arrives ? "You arrive" : day === me.leaves ? "You leave" : "",
        noBed: day < last && nowhereToSleep(trip, me, day) };
    })
    : Array.from({ length: trip.draftDays }, (_, n) => ({ key: String(n + 1), title: `Day ${n + 1}`, on: (i: Item) => i.draftDay === n + 1, tonight: undefined, arriving: false, away: "", zone: undefined, moment: "", noBed: false }));
  return (
    <>
      <Title title={trip.title} sub={<>{datesText(trip)}<span className="block">{me.name}'s {trip.startsOn ? "plan" : "draft plan"}</span></>} />
      {call && <p><b>Questions? Call {call}</b></p>}
      {days.map(({ key, title, on, tonight, arriving, away, zone, moment, noBed }, n) => {
        const items = yourDay(trip.items.filter(on), me, trip.people).mine;
        const going = trip.startsOn ? continuingOn(trip.items, me, key) : [];
        const note = trip.startsOn ? trip.dayNotes?.[key] : undefined;
        const landed = landingsOn(trip.items, me, trip.startsOn ? { day: key } : { draftDay: Number(key) });
        const [there, home] = trip.startsOn ? [theirWay(trip, me, "there", key), theirWay(trip, me, "home", key)] : [null, null];
        // In with the day's plan by its time. Without one, getting there is first and leaving is last.
        const plan = items.map((i) => ({ at: i.at, row: row(i) }));
        const place = (one: typeof there, last: boolean) => { if (!one) return; const at = one.at ? plan.findIndex((x) => x.at && x.at > one.at!) : last ? -1 : 0; plan.splice(at < 0 ? plan.length : at, 0, one); };
        place(there, false);
        place(home, true);
        const room = tonight?.rooms.find((r) => r.people.includes(me.id));
        return (
          <Fragment key={key}>
          {trip.startsOn && <StopHeading days={days.map((d) => d.key)} at={n} />}
          <section>
            <h2>{title}</h2>
            {note && <p className="pre">{note}</p>}
            {moment && <p><b>{moment}</b></p>}
            {zone && <p>Times from here are {zoneCity(zone)} time.</p>}
            <ul className={short ? "short" : ""}>
              {away && <li><span className="clock" /><div>{away}</div></li>}
              {landed.map((i) => <Row key={`land-${i.id}`} time={i.until ? timeText(i.until) : ""} name={i.to ? `${arrivesWord(i.kind)} in ${i.to}` : arrivesWord(i.kind)}><span className="block">{i.title}</span></Row>)}
              {going.map((i) => <Row key={`more-${i.id}`} name={i.title}><span className="block">{spanText(i, key)}</span></Row>)}
              {plan.map((x) => x.row)}
              {tonight && <Row time="Tonight" name={tonight.title}>
                {arriving && room && <span className="block"><b>Your room: {room.name}</b></span>}
                {!short && arriving && <>
                  {(tonight.address || tonight.town) && <span className="block">{tonight.address || tonight.town}</span>}
                  {tonight.checkInFrom && <span className="block">Check in from {timeText(tonight.checkInFrom)}</span>}
                  {codes && tonight.doorCode && <span className="block">Door code: {tonight.doorCode}</span>}
                  {codes && tonight.arriveNote && <span className="block pre">{tonight.arriveNote}</span>}
                  {codes && tonight.confirmation && <span className="block">Confirmation: {tonight.confirmation}</span>}
                </>}
              </Row>}
              {noBed && <Row time="Tonight" name="Nowhere to sleep yet" />}
              {!plan.length && !going.length && !landed.length && !tonight && !noBed && !away && <li><span className="clock" /><div>Nothing planned</div></li>}
            </ul>
          </section>
          </Fragment>
        );
      })}
      <GettingThere short={short} />
    </>
  );
}

/** Who gets there and leaves when, and who's in which car, for when there's no phone to look at. */
function GettingThere({ short }: { short: boolean }) {
  const { trip } = useTrip();
  const ways = ([["there", "Getting there"], ["home", "Going home"]] as const).map(([way, title]) => ({ title, said: legs(trip, way).said }));
  const cars = trip.cars ?? [];
  return (
    <>
      {ways.filter((w) => w.said.length).map(({ title, said }) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul className={short ? "short" : ""}>
            {said.map((l) => (
              <Row key={`${l.day} ${l.at} ${l.how} ${l.planned}`} time={l.at ? timeText(l.at) : ""} name={names(l.people.map((p) => p.name))}>
                <span className="block">{HOW_NAMES[l.how]}</span>
                {l.day && <span className="block">{weekdayText(l.day)}</span>}
                {l.planned && <span className="block">From the plan</span>}
                {!short && l.people.map((p) => {
                  const note = trip.travel?.find((x) => x.personId === p.id && x.way === (title === "Going home" ? "home" : "there"))?.note;
                  return note ? <span key={p.id} className="block">{l.people.length > 1 ? `${p.name}: ${note}` : note}</span> : null;
                })}
              </Row>
            ))}
          </ul>
        </section>
      ))}
      {cars.length > 0 && <section>
        <h2>Cars</h2>
        <ul className={short ? "short" : ""}>
          {cars.map((c) => {
            const riders = c.riders.map((id) => nameOf(trip, id));
            return (
              <Row key={c.id} name={c.title}>
                <span className="block">{c.driver ? `${nameOf(trip, c.driver)} is driving` : "No driver yet"}</span>
                {riders.length > 0 && <span className="block">Riding: {names(riders)}</span>}
                {!short && c.note && <span className="block">{c.note}</span>}
              </Row>
            );
          })}
        </ul>
      </section>}
    </>
  );
}

function Lists() {
  const { trip, me } = useTrip();
  const group = trip.packing.filter((p) => !p.mine && !p.buy);
  const parts: [string, PackItem[]][] = [
    ["Just yours", trip.packing.filter((p) => p.mine)],
    ["You're bringing for everyone", group.filter((p) => p.broughtBy === me.id)],
    ["Others are bringing", group.filter((p) => p.broughtBy && p.broughtBy !== me.id)],
    ["Nobody is bringing yet", group.filter((p) => !p.broughtBy)],
    ["To buy", trip.packing.filter((p) => p.buy)],
  ];
  return (
    <>
      <Title title="Packing list" sub={<>{trip.title}<span className="block">For {me.name}</span></>} />
      {!trip.packing.length && <p>Nothing is on the lists yet.</p>}
      {parts.filter(([, list]) => list.length).map(([title, list]) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul>{list.map((p) => {
            const theirs = title === "Others are bringing";
            return <li key={p.id}>{!theirs && <span className="box" role="img" aria-label={p.packed ? "Done" : "Not done"}>{p.packed ? "✓" : ""}</span>}<div>{p.title}{theirs && <span className="soft block">{nameOf(trip, p.broughtBy)}</span>}</div></li>;
          })}</ul>
        </section>
      ))}
    </>
  );
}
