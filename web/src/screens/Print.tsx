import { StopHeading } from "../Stops.tsx";
import { canComeText, petsOn } from "../../../shared/pets.ts";
import { useState, type ReactNode } from "react";
import type { Item, Job, PackItem, Person, Souvenir, Travel, TripView } from "../../../shared/types.ts";
import { addDays, daysBetween, weekdayText, zoneCity } from "../../../shared/dates.ts";
import { stillToBook } from "../../../shared/remind.ts";
import { aboardDuring, bedOn, nowhereToSleep, thereOn, yourDay, landingsOn, continuingOn, spanText } from "../../../shared/rules.ts";
import { arrivesWord, duringText, endsAfter, isTravel } from "../../../shared/flights.ts";
import { FlightLines } from "../Flight.tsx";
import { datesText, driveText, names, nameOf, timeText, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Icon, type IconName, Nothing } from "../ui.tsx";
import { iconOf } from "../../../shared/activities.ts";
import { leavesOn, longText, withoutHome } from "../../../shared/leaving.ts";
import { Credit } from "../Credit.tsx";
import { STATUS_NAMES, type How } from "../../../shared/types.ts";
import { drivingText, HOW_NAMES, legs, ownWay, stillIn } from "../../../shared/travel.ts";
import { isFirm } from "../Status.tsx";
import { bookerText } from "../Booking.tsx";
import { inOrder, jobsOn, jobWhen, nobodyDoes } from "../../../shared/jobs.ts";
import { print } from "../phone.ts";
import { leaveTo } from "../nav.ts";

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
  // People's own numbers, the same way (the owner's choice, 31 December 2026). A hotel's and a restaurant's are always printed.
  const [people, setPeople] = useState(false), withNumber = trip.people.filter((p) => p.phone && p !== who);
  // Without dates it's the draft that gets printed, by day number.
  const draft = !lists && !trip.startsOn;
  const back = `#/t/${trip.id}/${lists ? "packing" : who !== me ? "people" : draft ? "draft" : "days"}`;
  // A copy kept on this phone from before doesn't say how many days there are.
  if (draft && !trip.draftDays) return <><Head title="Print" back={back} /><Nothing title="There's no plan to print yet"><p>Nothing is drafted and the trip has no dates.</p></Nothing></>;
  return (
    <>
      <div className="stack narrow noprint">
        <Head title="Print" back={back} />
        {!lists && planner && trip.people.length > 1 && <label className="field"><span className="label">Whose plan?</span><select value={who.id} onChange={(e) => leaveTo(`#/t/${trip.id}/print/${e.target.value}`)}>{trip.people.map((p) => <option key={p.id} value={p.id}>{p.id === me.id ? "Mine" : p.name}</option>)}</select></label>}
        {!lists && <Choice value={short ? "short" : "full"} options={[["full", "Full"], ["short", "Short"]]} onChange={(v) => setShort(v === "short")} />}
        {!lists && !short && <label className="tick"><input type="checkbox" checked={codes} onChange={(e) => setCodes(e.target.checked)} /><span>{draft ? "Include confirmation numbers" : <>Include door codes, arrival notes and confirmation numbers<span className="soft block">Arrival notes can have Wi-Fi passwords.</span></>}</span></label>}
        {!lists && !short && withNumber.length > 0 && <label className="tick"><input type="checkbox" checked={people} onChange={(e) => setPeople(e.target.checked)} /><span>Include people's phone numbers</span></label>}
        <Choice label="Text size" value={large ? "large" : "regular"} options={[["regular", "Regular"], ["large", "Large"]]} onChange={(v) => setLarge(v === "large")} />
        {!lists && who !== me && <Field label="Who can they call?" optional maxLength={80} value={call} onChange={(e) => { setCall(e.target.value); keepCall(trip.id, e.target.value); }} placeholder="e.g. Sam, 555-0100" hint="Printed at the top. It's only kept on this device." />}
        <Btn kind="main" onClick={print}>Print</Btn>
      </div>
      <article className={`paper narrow ${large ? "large" : ""}`}>{lists ? <Lists /> : <Plan who={who} short={short} codes={codes && !short} numbers={people && !short ? withNumber : []} call={who !== me ? call.trim() : ""} />}</article>
    </>
  );
}

/** A line that isn't about one thing on the plan, under the names of what is. */
const Said = ({ children }: { children: ReactNode }) => <li><span className="clock" /><span className="pic" /><div>{children}</div></li>;
const HOW_ICONS: Record<How, IconName> = { fly: "flight", drive: "drive", ride: "drive", train: "train", bus: "bus", ferry: "boat", other: "travel" };

const Title = ({ title, sub }: { title: string; sub: ReactNode }) => <header><h1>{title}</h1><p className="soft">{sub}</p></header>;

/** The owner's choice, 30 December 2026: plain outlines, which look the same on a black and white printer, over the app's colored circles. */
const Row = ({ time, icon, name, children }: { time?: string; icon: IconName; name: string; children?: ReactNode }) => (
  <li><span className="clock">{time}</span><span className="pic"><Icon name={icon} /></span><div><b>{name}</b>{children}</div></li>
);

/**
 * A heading and its rows. The heading, what's under it and the first row are one block, so a page never ends on a heading.
 * It takes this: Safari, which is what an iPhone prints with, ignores `break-after: avoid`.
 */
function Part({ over, title, lead, short, rows }: { over?: ReactNode; title: string; lead?: ReactNode; short: boolean; rows: ReactNode[] }) {
  const [first, ...rest] = rows.filter(Boolean);
  const list = short ? "short" : "";
  return (
    <section>
      <div className="kept">{over}<h2>{title}</h2>{lead}{first && <ul className={list}>{first}</ul>}</div>
      {rest.length > 0 && <ul className={list}>{rest}</ul>}
    </section>
  );
}

function theirWay(trip: TripView, who: Person, way: Travel["way"], day: string) {
  const w = ownWay(trip, who, way, day);
  return w && { at: w.at, row: <Row key={way} time={w.at ? timeText(w.at) : ""} icon="travel" name={w.title}><span className="block">{w.how}</span>{w.note && <span className="block">{w.note}</span>}</Row> };
}

function Plan({ who, short, codes, numbers, call }: { who: Person; short: boolean; codes: boolean; numbers: Person[]; call: string }) {
  const { trip: all, me: reader, there } = useTrip();
  // Somebody else's says what they'd see in the app, so a place only planners see isn't on it.
  const trip = who === reader ? withoutHome(all) : { ...withoutHome(all), stays: all.stays.filter((s) => s.shown) }, me = who;
  const aboard = (i: Item) => aboardDuring(trip.items, me, trip.people, i);
  const row = (i: Item) => (
    <Row key={i.id} time={i.at ? timeText(i.at) : ""} icon={iconOf(i)} name={i.title}>
      {!isFirm(i) && <span className="block">{STATUS_NAMES[i.status]}</span>}
      {aboard(i) && <span className="block">{duringText(aboard(i)!.kind)}</span>}
      {stillToBook(i, there.day) && <span className="block">Still to book</span>}
      {stillToBook(i, there.day) && i.booker && <span className="block">{bookerText(i, trip)}</span>}
      {i.lastDay && <span className="block">{spanText(i, i.day!)}</span>}
      {!short && <>
        {isTravel(i.kind) ? <FlightLines item={i} block /> : i.until && !i.lastDay && <span className="block">Until {timeText(i.until)}{endsAfter(i) ? " the next day" : ""}</span>}
        {i.place && <span className="block">{i.place}</span>}
        {i.phone && <span className="block">Phone: {i.phone}</span>}
        {petsOn(i, trip.pets).map((x) => <span key={x.pet.id} className="block">{canComeText(x)}</span>)}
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
      const tonight = day < last ? bedOn(trip, me, day) : undefined;
      return { key: day, title: weekdayText(day), on: (i: Item) => i.day === day, tonight, arriving: !!tonight && (day === first || bedOn(trip, me, addDays(day, -1)) !== tonight),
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
        const plan: { id?: string; at: string | null; row: ReactNode }[] = items.map((i) => ({ id: i.id, at: i.at, row: row(i) }));
        const place = (one: typeof there, last: boolean) => { if (!one) return; const at = one.at ? plan.findIndex((x) => x.at && x.at > one.at!) : last ? -1 : 0; plan.splice(at < 0 ? plan.length : at, 0, one); };
        // One from a place that isn't on this sheet isn't either.
        const leaving = trip.startsOn ? leavesOn(trip.leaves, me.id, key).filter((l) => !l.stayId || trip.stays.some((s) => s.id === l.stayId)) : [];
        for (const l of leaving) {
          // Before what it's for, even when the clock is ahead where they're leaving from.
          const n = plan.findIndex((x) => x.id === l.itemId || (x.at && x.at > l.at));
          plan.splice(n < 0 ? 0 : n, 0, { at: l.at, row: <Row key={`leave-${l.itemId}`} time={`By ${timeText(l.at).replace(" ", "\u00a0")}`} icon="drive" name={`Leave for ${l.to}`}><span className="block">About {longText(l.minutes)} of driving</span></Row> });
        }
        for (const j of trip.startsOn ? jobsOn(trip, me.id, key) : []) {
          const n = j.at ? plan.findIndex((x) => !x.at || x.at > j.at!) : -1;
          plan.splice(n < 0 ? plan.length : n, 0, { at: j.at, row: <Row key={`job-${j.id}`} time={j.at ? timeText(j.at) : ""} icon="check" name={j.title}><span className="block">Your job</span>{!short && j.note && <span className="block pre">{j.note}</span>}</Row> });
        }
        place(there, false);
        place(home, true);
        const room = tonight?.rooms.find((r) => r.people.includes(me.id));
        const rows = [
          away && <Said key="away">{away}</Said>,
          ...landed.map((i) => <Row key={`land-${i.id}`} time={i.until ? timeText(i.until) : ""} icon={iconOf(i)} name={i.to ? `${arrivesWord(i.kind)} in ${i.to}` : arrivesWord(i.kind)}><span className="block">{i.title}</span></Row>),
          ...going.map((i) => <Row key={`more-${i.id}`} icon={iconOf(i)} name={i.title}><span className="block">{spanText(i, key)}</span></Row>),
          ...plan.map((x) => x.row),
          tonight && <Row key="tonight" time="Tonight" icon="bed" name={tonight.title}>
            {arriving && room && <span className="block"><b>Your room: {room.name}</b></span>}
            {!short && arriving && <>
              {(tonight.address || tonight.town) && <span className="block">{tonight.address || tonight.town}</span>}
              {tonight.phone && <span className="block">Phone: {tonight.phone}</span>}
              {tonight.checkInFrom && <span className="block">Check in from {timeText(tonight.checkInFrom)}</span>}
              {codes && tonight.doorCode && <span className="block">Door code: {tonight.doorCode}</span>}
              {codes && tonight.arriveNote && <span className="block pre">{tonight.arriveNote}</span>}
              {codes && tonight.confirmation && <span className="block">Confirmation: {tonight.confirmation}</span>}
            </>}
          </Row>,
          noBed && <Row key="nobed" time="Tonight" icon="bed" name="Nowhere to sleep yet" />,
          !plan.length && !going.length && !landed.length && !tonight && !noBed && !away && <Said key="nothing">Nothing planned</Said>,
        ];
        return (
          <Part key={key} short={short} title={title} rows={rows}
            over={trip.startsOn && <StopHeading days={days.map((d) => d.key)} at={n} />}
            lead={<>
              {note && <p className="pre">{note}</p>}
              {moment && <p><b>{moment}</b></p>}
              {zone && <p>Times from here are {zoneCity(zone)} time.</p>}
            </>} />
        );
      })}
      <GettingThere short={short} />
      {numbers.length > 0 && <Part title="Phone numbers" short={short} rows={numbers.map((p) => <Row key={p.id} icon="call" name={p.name}><span className="block">{p.phone}</span></Row>)} />}
      {trip.leaves?.some((l) => l.who.includes(me.id)) && <Credit />}
    </>
  );
}

/** Who gets there and leaves when, and who's in which car, for when there's no phone to look at. */
function GettingThere({ short }: { short: boolean }) {
  const { trip, there } = useTrip();
  const ways = ([["there", "Getting there"], ["home", "Going home"]] as const).map(([way, title]) => ({ title, said: legs(trip, way).said }));
  const cars = trip.cars ?? [];
  return (
    <>
      {ways.filter((w) => w.said.length).map(({ title, said }) => (
        <Part key={title} title={title} short={short} rows={said.map((l) => (
          <Row key={`${l.day} ${l.at} ${l.how} ${l.planned}`} time={l.at ? timeText(l.at) : ""} icon={HOW_ICONS[l.how]} name={names(l.people.map((p) => p.name))}>
            <span className="block">{HOW_NAMES[l.how]}</span>
            {l.day && <span className="block">{weekdayText(l.day)}</span>}
            {l.planned && <span className="block">From the plan</span>}
            {!short && l.people.map((p) => {
              const note = trip.travel?.find((x) => x.personId === p.id && x.way === (title === "Going home" ? "home" : "there"))?.note;
              return note ? <span key={p.id} className="block">{l.people.length > 1 ? `${p.name}: ${note}` : note}</span> : null;
            })}
          </Row>
        ))} />
      ))}
      {cars.length > 0 && <Part title="Cars" short={short} rows={cars.map((c) => {
        const riders = stillIn({ driver: null, riders: c.riders }, trip.people, there.day).map((id) => nameOf(trip, id));
        return (
          <Row key={c.id} icon="drive" name={c.title}>
            <span className="block">{drivingText(c, trip.people, there.day)}</span>
            {riders.length > 0 && <span className="block">Riding: {names(riders)}</span>}
            {!short && c.note && <span className="block">{c.note}</span>}
          </Row>
        );
      })} />}
    </>
  );
}

function Lists() {
  const { trip, me } = useTrip();
  const group = trip.packing.filter((p) => !p.mine && !p.buy && !p.everyone);
  const parts: [string, PackItem[]][] = [
    ["Just yours", trip.packing.filter((p) => p.mine)],
    ["Everyone brings their own", trip.packing.filter((p) => p.everyone)],
    ["You're bringing for everyone", group.filter((p) => p.broughtBy === me.id)],
    ["Others are bringing", group.filter((p) => p.broughtBy && p.broughtBy !== me.id)],
    ["Nobody is bringing yet", group.filter((p) => !p.broughtBy)],
    ["To buy", trip.packing.filter((p) => p.buy)],
  ];
  const jobs: [string, Job[]][] = [
    ["Your jobs", inOrder((trip.jobs ?? []).filter((j) => j.who === me.id))],
    ["What others are doing", inOrder((trip.jobs ?? []).filter((j) => j.who && j.who !== me.id))],
    ["Nobody is doing yet", inOrder((trip.jobs ?? []).filter(nobodyDoes))],
  ];
  const souvenirs: [string, Souvenir[]][] = [
    ["Your souvenirs", trip.souvenirs.filter((s) => s.mine)],
    ["Souvenirs for everyone", trip.souvenirs.filter((s) => !s.mine)],
  ];
  return (
    <>
      <Title title="Lists" sub={<>{trip.title}<span className="block">For {me.name}</span></>} />
      {!trip.packing.length && !trip.souvenirs.length && !trip.jobs?.length && <p>Nothing is on the lists yet.</p>}
      {parts.filter(([, list]) => list.length).map(([title, list]) => (
        <Part key={title} title={title} short={false} rows={list.map((p) => {
            const theirs = title === "Others are bringing";
            return <li key={p.id}>{!theirs && <span className="box" role="img" aria-label={p.packed ? "Done" : "Not done"}>{p.packed ? "✓" : ""}</span>}<div>{p.title}{theirs && <span className="soft block">{nameOf(trip, p.broughtBy)}</span>}</div></li>;
        })} />
      ))}
      {jobs.filter(([, list]) => list.length).map(([title, list]) => (
        <Part key={title} title={title} short={false} rows={list.map((j) => <li key={j.id}>{j.who === me.id && <span className="box" role="img" aria-label={j.done ? "Done" : "Not done"}>{j.done ? "✓" : ""}</span>}<div>{j.title}{jobWhen(trip, j) && <span className="soft block">{jobWhen(trip, j)}</span>}{j.who && j.who !== me.id && <span className="soft block">{nameOf(trip, j.who)}</span>}{j.done && j.who !== me.id && <span className="soft block">Done</span>}</div></li>)} />
      ))}
      {souvenirs.filter(([, list]) => list.length).map(([title, list]) => (
        <Part key={title} title={title} short={false} rows={list.map((s) => <li key={s.id}><span className="box" role="img" aria-label={s.got ? "Done" : "Not done"}>{s.got ? "✓" : ""}</span><div>{s.mine ? s.who || "Me" : s.what}{s.mine && s.what && <span className="soft block">{s.what}</span>}{s.getBy && <span className="soft block">{nameOf(trip, s.getBy)}</span>}</div></li>)} />
      ))}
    </>
  );
}
