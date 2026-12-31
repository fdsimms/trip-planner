import { useState } from "react";
import type { Item, LocalTaxi } from "../../shared/types.ts";
import { changed, same } from "../../shared/edits.ts";
import { daysBetween, timeText, weekdayText } from "../../shared/dates.ts";
import { placeFrom } from "../../shared/maps.ts";
import { hasLeft, needsBooking, theirTravel } from "../../shared/rules.ts";
import { beThereBy, mayChangeRide, rideHint, rideOn, ridePlaces, rideTo, ridesToPick, rideTitle, rideWith, rideZone, stationOf, stationPlace, TAXI } from "../../shared/taxis.ts";
import { openLink, phoneOf, takesPlace } from "../../shared/rideApps.ts";
import { wasText } from "../../shared/changeWords.ts";
import { ticketsOn } from "../../shared/tickets.ts";
import { Comments } from "./Comments.tsx";
import { copyText, names, site, useTrip } from "./ctx.ts";
import { useSawNews } from "./NewNews.tsx";
import { PlaceField } from "./PlaceField.tsx";
import { AddTicket, TicketRows } from "./Tickets.tsx";
import { Btn, Choice, Field, Icon, Remove, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";
import { Who, Whos } from "./Who.tsx";
import { callLink } from "../../shared/calling.ts";

const PHONE = phoneOf(navigator.userAgent, navigator.maxTouchPoints ?? 0);
/** Picked for one that isn't offered. Nothing real is called this. */
const ELSE = " ";

/** What starts a new ride: what it gets them to, or where it goes and which day. */
export interface NewRide { to?: Item; day?: string; draft?: number; where?: string }

/** Plans a ride, or changes one. Where it goes and the day are only asked when they aren't known. */
export function RideForm({ item, start = {}, onBack, onClose }: { item?: Item; start?: NewRide; /** Back to the other ways of getting somewhere. */ onBack?: () => void; onClose: () => void }) {
  const { trip, me, act, say, there } = useTrip();
  const by = start.to && beThereBy(start.to), first = item?.day ?? by?.day ?? start.to?.day ?? start.day ?? (trip.startsOn && trip.endsOn ? (there.day > trip.startsOn && there.day <= trip.endsOn ? there.day : trip.startsOn) : "");
  const [f, setF] = useState(() => ({
    airline: item?.airline ?? "", other: "", where: item ? item.to : start.to ? stationOf(start.to) : (start.where ?? ""), to: item?.to ?? "", place: item?.place ?? "", drop: null as { lat: number; lng: number } | null,
    day: first, draft: String(item?.draftDay ?? start.draft ?? 1), at: item?.at ?? "", who: item?.in ?? [me.id], booked: item ? !item.book : false, note: item?.note ?? "", confirmation: item?.confirmation ?? "",
  }));
  const rider = trip.people.find((p) => p.id === (f.who.includes(me.id) ? me.id : f.who[0])) ?? me;
  const places = trip.startsOn ? ridePlaces(trip, rider, f.day) : [], offered = start.to ? { to: stationOf(start.to), place: stationPlace(start.to), item: start.to } : places.find((p) => p.to === f.where);
  // One that goes somewhere of its own keeps it, on whichever day it's moved to.
  const elsewhere = !offered && (f.where === ELSE || !!item || !places.length), to = offered?.item;
  // Before there's a time, a ride to where they sleep is taken to be after they've come in.
  const at = f.at || (to ? null : "23:59"), { names: apps, there: list } = ridesToPick(trip.startsOn ? rideZone(trip, rider, f.day, at, to) : null, trip.taxis);
  const which = [...new Set([...apps, ...(item ? [item.airline] : [])])], hint = f.who.includes(me.id) && trip.startsOn ? rideHint(trip, me, f.day, at, to) : "";
  const goes = elsewhere ? { to: f.to.trim(), place: f.place, drop: f.drop } : { to: offered?.to ?? "", place: offered?.place ?? "", drop: null };
  const body = { airline: f.airline === ELSE ? f.other.trim() : f.airline, ...goes, ...(trip.startsOn ? { day: f.day } : { draftDay: Number(f.draft) }), at: f.at, who: f.who, book: !f.booked, ...(item ? { note: f.note, confirmation: f.confirmation } : {}) };
  const [was] = useOpened(body), [, edited] = useOpened(f);
  const save = async () => {
    if (!body.airline) return say("Pick which one it is.", true);
    if (!body.to) return say("Say where it goes.", true);
    if (!f.who.length) return say("Pick who's in it.", true);
    const send = item ? changed(was, body, [["to", "place", "drop"]]) : body;
    if (await act(item ? "PATCH" : "POST", item ? `/items/${item.id}` : "/items", item ? { ...send, ...(same(was.who, f.who) ? {} : { whoWas: was.who }) } : { kind: "taxi", ...body }, item ? "Saved" : "Added")) onClose();
  };
  const typeTo = (e: { target: { value: string } }) => { const link = placeFrom(e.target.value); setF({ ...f, drop: null, ...(link ? { to: link.name.slice(0, 60), place: link.address } : { to: e.target.value }) }); };
  // The night before counts too, for something that leaves in the small hours.
  const askDay = !!item || (!start.to && !start.where) || (by?.time ?? "12:00") < "06:00";
  const taxi = f.airline === TAXI, title = item ? "Change this ride" : start.to ? `Ride to ${stationOf(start.to)}` : start.where ? `Ride to ${start.where}` : "Add a taxi or rideshare";
  return (
    <Sheet title={title} unsaved={edited} onClose={onClose}>
      {!start.to && !start.where && places.length > 0 && <Choice label="Where does it go?" value={offered ? f.where : elsewhere ? ELSE : ""} options={[...places.map((p) => [p.to, p.to.replace(/^the /, "The ")] as const), [ELSE, "Somewhere else"] as const]} onChange={(where) => setF({ ...f, where })} />}
      {elsewhere && <>
        <PlaceField label={places.length ? "What's that called?" : "Where does it go?"} day={f.day} value={f.to} onType={typeTo} onPick={(x) => setF({ ...f, to: x.name.slice(0, 60), place: x.whole, drop: { lat: x.lat, lng: x.lng } })} placeholder="e.g. the ferry dock" hint="It's used in the ride's name, such as Taxi to the ferry dock." />
        <Field label="Address" optional maxLength={200} value={f.place} onChange={(e) => setF({ ...f, place: e.target.value, drop: null })} placeholder="e.g. 3 Wharf Street, Gull Cove" />
      </>}
      {askDay && (trip.startsOn && trip.endsOn
        ? <label className="field"><span className="label">Which day?</span><select value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })}>{daysBetween(trip.startsOn, trip.endsOn).map((d) => <option key={d} value={d}>{weekdayText(d)}</option>)}</select></label>
        : <label className="field"><span className="label">Which day?</span><select value={f.draft} onChange={(e) => setF({ ...f, draft: e.target.value })}>{Array.from({ length: trip.draftDays ?? 1 }, (_, i) => <option key={i} value={i + 1}>Day {i + 1}</option>)}</select></label>)}
      <div className="stack tight">
        <Choice label="Which one?" value={f.airline} options={[...which.map((n) => [n, n] as const), [ELSE, "Something else"] as const]} onChange={(airline) => setF({ ...f, airline })} />
        <p className="hint">{list ? `${names(list.apps.map((a) => a.name))} ${list.apps.length === 1 ? "is" : "are"} used in ${list.country}.${list.missing ? ` ${list.missing} doesn't run there.` : ""}` : "We don't know which apps people use there."}</p>
      </div>
      {f.airline === ELSE && <Field label="Which taxi or app?" maxLength={40} value={f.other} onChange={(e) => setF({ ...f, other: e.target.value })} placeholder="e.g. Cove Taxi" />}
      <Field label="Pickup time" optional type="time" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} hint={hint || undefined} />
      {trip.people.length > 1 && <div className="field" role="group" aria-label="Who's in it?"><span className="label">Who's in it?</span><div className="choice wrap">{trip.people.filter((p) => !hasLeft(p, there.day) || f.who.includes(p.id)).map((p) => <button type="button" key={p.id} aria-pressed={f.who.includes(p.id)} onClick={() => setF({ ...f, who: f.who.includes(p.id) ? f.who.filter((x) => x !== p.id) : [...f.who, p.id] })}><Who id={p.id} /></button>)}</div></div>}
      {taxi
        ? <Choice label="Does it need booking?" value={f.booked ? "no" : "yes"} options={[["no", "No, or it's booked"], ["yes", "Still to book"]]} onChange={(v) => setF({ ...f, booked: v === "no" })} />
        : <Choice label="Is it booked?" value={f.booked ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes"]]} onChange={(v) => setF({ ...f, booked: v === "yes" })} />}
      {item && <><Field label="Confirmation number" optional maxLength={60} value={f.confirmation} onChange={(e) => setF({ ...f, confirmation: e.target.value })} placeholder="e.g. AB12CD" /><Field label="Note" area optional value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Wait at the side door" /></>}
      <Btn kind="main" onClick={save}>Save</Btn>
      {onBack && <Btn kind="ghost" onClick={onBack}>Pick another way to travel</Btn>}
      {item && <Remove label="Take this ride off the plan" sure={`Take ${item.title} off the plan for everyone? A ride that's booked has to be canceled in its own app too.`} onRemove={async () => { if (await act("DELETE", `/items/${item.id}`, undefined, "Taken off")) onClose(); }} />}
    </Sheet>
  );
}

/** One the group added: its number to call, or else its site. */
export function LocalLink({ taxi: t, kind = "", short }: { taxi: LocalTaxi; kind?: string; /** Its name is beside it already. */ short?: boolean }) {
  const name = short ? "" : ` ${t.name}`;
  if (t.phone) return <a className={`btn ${kind}`} href={callLink(t.phone)} aria-label={`Call ${t.name}`}>Call{name}</a>;
  return t.url ? <a className={`btn ${kind}`} href={t.url} target="_blank" rel="noreferrer" aria-label={`Open ${t.name}`}>Open{name}</a> : null;
}
/** Opens the ride's own app, or calls the company. Nothing for a taxi off the street. Where they're going is given only while it's still to be booked. */
export function OpenRide({ ride, kind = "dark" }: { ride: Item; kind?: string }) {
  const { trip } = useTrip();
  const { app, local } = rideWith(ride, trip.taxis);
  if (local) return <LocalLink taxi={local} kind={kind} />;
  return app ? <a className={`btn ${kind}`} href={openLink(app, needsBooking(ride) ? (ride.drop ?? null) : null, PHONE)} target="_blank" rel="noreferrer">Open {app.name}</a> : null;
}
export function BookedIt({ ride, kind = "" }: { ride: Item; kind?: string }) {
  const { act } = useTrip();
  return <Btn kind={kind} onClick={() => act("PATCH", `/items/${ride.id}`, { book: false }, "Marked as booked")}>I booked it</Btn>;
}

/** A ride's own sheet, with what somebody needs while they're waiting for it. */
export function RideSheet({ item: i, onClose }: { item: Item; onClose: () => void }) {
  const { trip, me, planner, act, say, there } = useTrip();
  const [editing, setEditing] = useState(false);
  // Looking at it is what clears it, so it's kept from when this was opened.
  const [was] = useState(() => wasText(trip.changes, i.id));
  useSawNews([i.id, ...ticketsOn(trip, { itemId: i.id }).map((t) => t.id)]);
  if (editing) return <RideForm item={i} onClose={() => setEditing(false)} />;
  const { app, local } = rideWith(i, trip.taxis), mine = i.in.includes(me.id), may = mayChangeRide(i, me.id, planner), over = !!i.day && i.day < there.day;
  const book = needsBooking(i) && !over, tickets = ticketsOn(trip, { itemId: i.id }).length;
  const to = i.day ? ridePlaces(trip, me, i.day).find((p) => p.to === i.to)?.item : undefined, hint = mine && i.day && !over ? rideHint(trip, me, i.day, i.at ?? (to ? null : "23:59"), to) : "";
  const filled = !!app && takesPlace(app) && !!i.drop && book, address = i.place || i.to;
  const say2 = (coming: boolean | null) => act("PUT", `/items/${i.id}/coming`, { coming });
  return (
    <Sheet title={i.title} unsaved={false} onClose={onClose}>
      <div>{i.day && <p><b>{weekdayText(i.day)}</b></p>}{i.draftDay && <p><b>Day {i.draftDay}</b></p>}<p>{i.at ? `Comes at ${timeText(i.at)}` : "Nobody has said what time it comes"}</p>{!needsBooking(i) && i.airline !== TAXI && <p>Booked</p>}</div>
      {was && <p><span className="tag no">{was}</span></p>}
      {hint && <div>{/^You /.test(hint) && <p><b>{hint.startsWith("You land") ? "After you land" : "After you arrive"}</b></p>}<p>{hint}</p></div>}
      {trip.people.length > 1 && <Whos ids={i.in} you="You" />}
      {book && <div className="note off"><p><b>Still to book</b></p>{local?.note && <p>{local.note}</p>}{app && <p>{filled ? `${app.name} opens with where you're going filled in. Pick the time there.` : `Put in where you're going, and pick the time in ${app.name}.`}</p>}<div className="row"><OpenRide ride={i} />{may && <BookedIt ride={i} />}</div></div>}
      <div className="stack tight">
        <div><p><b>{address}</b></p>{app && book && !filled && <p className="soft">Copy the address, then paste it in {app.name}.</p>}{!app && !over && <p className="soft">You can show this to the driver.</p>}</div>
        <div className="row"><Btn onClick={() => copyText(address, say)}>Copy the address</Btn>{!book && !over && <OpenRide ride={i} />}</div>
      </div>
      {mine && i.confirmation && <p>Confirmation number<br /><b className="code">{i.confirmation}</b></p>}
      {i.note && <p className="pre">{i.note}</p>}
      {i.url && <a href={i.url} target="_blank" rel="noreferrer">Open {site(i.url)}</a>}
      {!book && local?.note && !over && <p className="pre">{local.note}</p>}
      {tickets > 0 && <section className="stack tight"><h2>Tickets</h2><TicketRows on={{ itemId: i.id }} /><AddTicket on={{ itemId: i.id }} label="Add a ticket or PDF" /></section>}
      {!over && !(mine && i.in.length === 1) && <div className="row"><Btn onClick={() => say2(mine ? null : true)}>{mine ? "I'm not in this ride" : "I'm in this ride too"}</Btn></div>}
      <Comments talk={i.talk} about={{ itemId: i.id }} placeholder="e.g. I'll be by the front door" />
      {may && <div className="row"><Btn onClick={() => setEditing(true)}>Change this ride</Btn>{!tickets && !app && <AddTicket on={{ itemId: i.id }} label="Add a ticket or PDF" kind="ghost" />}</div>}
    </Sheet>
  );
}

/** On the sheet of what somebody is traveling on: their rides to it and from it, or a way to plan them. */
export function RidesFor({ item: i }: { item: Item }) {
  const { trip, me, there } = useTrip();
  const [open, setOpen] = useState<string | NewRide | null>(null);
  if (i.kind === "drive" || !i.day || i.day < there.day || !theirTravel(trip.items, me).includes(i)) return null;
  const by = beThereBy(i), on = rideOn(trip, me, i), to = rideTo(trip.items, me.id, i), shown = trip.items.find((x) => x.id === open);
  const row = (r: Item) => <li key={r.id}><button type="button" className="line" onClick={() => setOpen(r.id)}><span className="dot taxi"><Icon name="taxi" size={20} /></span><span className="grow"><b>{r.title}</b>{needsBooking(r) && <span className="tag no">Still to book</span>}</span>{r.at ? <time>{timeText(r.at)}</time> : <Icon name="next" />}</button></li>;
  const rides = [to, on?.ride].filter((r) => !!r);
  return (
    <section className="stack tight">
      {rides.length > 0 && <ul className="rows">{rides.map(row)}</ul>}
      <div className="row links">
        {!to && (by?.day ?? i.day) >= trip.startsOn! && <Btn kind="ghost" onClick={() => setOpen({ to: i })}>Plan a ride to {stationOf(i)}</Btn>}
        {on && !on.ride && <Btn kind="ghost" onClick={() => setOpen({ day: on.day, where: on.to })}>Plan a ride to {on.to}</Btn>}
      </div>
      {shown && <RideSheet item={shown} onClose={() => setOpen(null)} />}
      {open && typeof open !== "string" && <RideForm start={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Under a ride's name in a list: who's in it, and whether it's booked. */
export function RideLines({ item: i }: { item: Item }) {
  const { trip } = useTrip();
  if (i.kind !== "taxi") return null;
  return <>{trip.people.length > 1 && <Whos ids={i.in} you="You" className="soft" />}{!needsBooking(i) && i.airline !== TAXI && <span className="soft">Booked</span>}</>;
}
