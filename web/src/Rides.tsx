import { Who, Whos } from "./Who.tsx";
import { weekdayText } from "../../shared/dates.ts";
import { isTaxi, isTravel } from "../../shared/flights.ts";
import { stillToBook } from "../../shared/remind.ts";
import type { Ride, TravelPart } from "../../shared/rides.ts";
import { needsBooking, spanText } from "../../shared/rules.ts";
import { TAXI } from "../../shared/taxis.ts";
import { HOW_NAMES } from "../../shared/travel.ts";
import type { Person, Way } from "../../shared/types.ts";
import { Going, Face } from "./art.tsx";
import { Booker, bookText } from "./Booking.tsx";
import { driveText, timeText, useTrip } from "./ctx.ts";
import { FlightLines, RouteLines, TripTimes, hasTimes } from "./Flight.tsx";
import { Btn, Icon } from "./ui.tsx";
import { iconOf } from "../../shared/activities.ts";

/** Who's in or on something, with you first. */
export function Riders({ people }: { people: Person[] }) {
  const { trip, me } = useTrip();
  // Traveling alone, there's nobody else it could be.
  if (trip.people.length === 1) return null;
  if (!people.length) return <span className="soft">Nobody yet</span>;
  const list = people.includes(me) ? [me, ...people.filter((p) => p !== me)] : people;
  if (people.length < trip.people.length) return <Whos ids={list.map((p) => p.id)} you="You" className="soft" />;
  return <span className="riders"><span aria-hidden="true"><Going people={list} /></span><span>Everyone</span></span>;
}

/** Something on the plan that gets people somewhere, or what they've said themselves. */
export function RideRow({ ride: r, day, under, way, onOpen, onSay }: { ride: Ride<Person>; /** The day in the heading, which isn't said again. */ day: string | null; under?: string; way?: Way; onOpen: (item: string) => void; onSay: (person: string) => void }) {
  const { trip, me, planner, today, there } = useTrip();
  const i = r.item, mine = r.people.includes(me);
  const when = i?.draftDay ? `Day ${i.draftDay}` : r.day && r.day !== day ? weekdayText(r.day) : "";
  if (i) {
    const boxed = hasTimes(i);
    const facts = (
      <>
        {i.lastDay && <span className="soft">{spanText(i, i.day!)}</span>}
        {i.driveMinutes ? <span className="soft">{driveText(i.driveMinutes)} of driving</span> : null}
        {i.place && !isTaxi(i.kind) && <span className="soft">{i.place}</span>}
      </>
    );
    const rest = (
      <>
        <Notes ride={r} />
        {stillToBook(i, there.day) && i.bookBy && <span className="soft">{bookText(i, today)}</span>}
        {stillToBook(i, there.day) && i.booker && <span className="soft"><Booker item={i} /></span>}
        {isTaxi(i.kind) && !needsBooking(i) && i.airline !== TAXI && <span className="soft">Booked</span>}
        <Riders people={r.people} />
      </>
    );
    const icon = <span className={`dot ${i.kind}`}><Icon name={iconOf(i)} size={20} /></span>;
    const end = stillToBook(i, there.day) ? <span className="tag no">To book</span> : <Icon name="next" />;
    return (
      <li>{boxed ? (
        <button type="button" className="ride" onClick={() => onOpen(i.id)}>
          <span className={`line ${i.status}`}>{icon}<span className="grow"><b>{i.title}</b></span>{end}</span>
          <TripTimes item={i} />
          <span className="more">
            <RouteLines item={i} under={under} />
            {facts}
            {mine && i.confirmation && <span className="pair"><span className="soft">Confirmation</span><b>{i.confirmation}</b></span>}
            {rest}
          </span>
        </button>
      ) : (
        <button type="button" className={`line wraps ${i.status}`} onClick={() => onOpen(i.id)}>
          {icon}
          <span className="grow"><b>{i.title}</b>
            {when && <span className="soft">{when}</span>}
            {isTravel(i.kind) ? <FlightLines item={i} leaves under={under} /> : i.at && <span className="soft">{timeText(i.at)}{i.until && !i.lastDay ? ` to ${timeText(i.until)}` : ""}</span>}
            {facts}
            {mine && i.confirmation && <span className="soft">Confirmation {i.confirmation}</span>}
            {rest}
          </span>
          {end}
        </button>
      )}</li>
    );
  }
  const words = (
    <><span className={`dot ${r.car || r.how === "drive" ? "car" : ""}`}><Icon name={r.car || r.how === "drive" ? "car" : "travel"} size={20} /></span>
      <span className="grow"><b>{r.car?.title ?? HOW_NAMES[r.how!]}</b>
        {when && <span className="soft">{when}</span>}
        {r.at && <span className="soft">{way === "home" ? "Leaves" : "Gets there"} at {timeText(r.at)}</span>}
        <Notes ride={r} />
        <Riders people={r.people} />
      </span></>
  );
  // Your own is yours to change, and a planner can change anyone's.
  const whose = mine ? me.id : planner ? r.people[0]!.id : null;
  return <li>{whose ? <button type="button" className="line wraps" onClick={() => onSay(whose)}>{words}<span className="see">Change</span></button> : <div className="line">{words}</div>}</li>;
}
function Notes({ ride: r }: { ride: Ride<Person> }) {
  return <>{r.notes.map((n) => <span key={n.id} className="soft">{r.people.length > 1 && <><Who id={n.id} />: </>}{n.text}</span>)}</>;
}

// More than this many people who haven't said are in one row together.
const APART = 4;

/** Getting there, a move between two stops, or going home. */
export function Part({ part: p, onOpen, onSay, onAdd }: { part: TravelPart<Person>; onOpen: (item: string) => void; onSay: (person: string, way: Way) => void; onAdd: () => void }) {
  const { trip, me, planner, there } = useTrip();
  const over = !!p.day && p.day < there.day;
  const ask = p.quiet.includes(me), others = p.quiet.filter((x) => x !== me);
  const quiet = others.length > APART ? [others] : others.map((x) => [x]);
  const say = (person: string) => onSay(person, p.way ?? p.another!);
  const nothing = !p.way && !p.rides.length;
  const add = planner && !!trip.startsOn;
  // A planner says it for anyone, themselves included, so they get one link for all of them.
  const group = planner && trip.people.length > 1 && p.way && p.rides.some((r) => r.item) ? p.way : undefined;
  const another = group ?? (over ? undefined : p.another);
  return (
    <section><h2>{p.title}</h2>{p.day && <p className="soft">{weekdayText(p.day)}</p>}
      <ul className="rows">
        {ask && <li className={over ? "" : "yours"}><button type="button" className="line wraps" onClick={() => say(me.id)}><Face person={me} /><span className="grow"><b>{over ? "You haven't said" : p.way === "home" ? "How are you getting home?" : "How are you getting there?"}</b></span><span className="see">Say how</span></button></li>}
        {p.rides.map((r) => <RideRow key={r.key} ride={r} day={p.day} under={p.title} way={p.way} onOpen={onOpen} onSay={say} />)}
        {quiet.map((l) => {
          const words = <>{l.length === 1 && <Face person={l[0]!} />}<span className="grow"><b>{l.length > 1 ? <Whos ids={l.map((x) => x.id)} /> : l[0]!.name}</b><span className="soft">{l.length > 1 ? "Haven't said" : "Hasn't said"}</span></span></>;
          return <li key={l[0]!.id}>{planner ? <button type="button" className="line wraps" onClick={() => say(l[0]!.id)}>{words}<span className="see">Say how</span></button> : <div className="line">{words}</div>}</li>;
        })}
        {nothing && <li>{add ? <button type="button" className="line wraps" onClick={onAdd}><span className="dot"><Icon name="travel" size={20} /></span><span className="grow"><b>Nothing added yet</b></span><span className="see">Add</span></button> : <div className="line"><span className="dot"><Icon name="travel" size={20} /></span><span className="grow"><b>Nothing added yet</b></span></div>}</li>}
      </ul>
      {another && <div className="row links"><Btn kind="ghost" onClick={() => onSay(me.id, another)}>{group ? "Someone's" : "I'm"} {another === "home" ? "leaving" : "getting there"} another way</Btn></div>}
    </section>
  );
}
