import { CanCome, CanComeFields } from "../PetRules.tsx";
import { Who, Whos } from "../Who.tsx";
import { useSawNews } from "../NewNews.tsx";
import { wasText } from "../../../shared/changeWords.ts";
import type { PlanDraft, SentIn } from "../../../shared/sent.ts";
import { Fragment, useEffect, useRef, useState } from "react";
import { stillToBook } from "../../../shared/remind.ts";
import { DayNote } from "../DayNote.tsx";
import { PlaceField } from "../PlaceField.tsx";
import type { Found } from "../../../shared/places.ts";
import { AddTicket, KeepFiles, OpenTicket, TicketRows, worthKeeping } from "../Tickets.tsx";
import { ticketsOn } from "../../../shared/tickets.ts";
import { StopHeading, StopsHint } from "../Stops.tsx";
import { STATUSES, STATUS_NAMES, WAYS, type Item, type ItemKind, type Status, type Stay } from "../../../shared/types.ts";
import { dayRoute, isMapLink, placeFrom, pointOf } from "../../../shared/maps.ts";
import { MoveDay } from "../MoveDay.tsx";
import { addDays, daysBetween, weekdayText, dayText, zoneCity } from "../../../shared/dates.ts";
import { aboardDuring, awayFor, doubleBooked, isIdea, isSkipped, needsBooking, nightAboard, notPicked, bedOn, wokeIn, yourDay, sleepsOn, thereOn, sleepers, landingsOn, continuingOn, nowhereToSleep, spanText } from "../../../shared/rules.ts";
import { arrivesWord, duringText, endsAfter, isTaxi, isTravel } from "../../../shared/flights.ts";
import { FlightLines } from "../Flight.tsx";
import { directions, driveText, mapOf, names, nameOf, site, timeText, useTrip } from "../ctx.ts";
import { BookIt, Booker, bookText, CantBook } from "../Booking.tsx";
import { JobRow, JobSheet } from "../Jobs.tsx";
import { jobsOn } from "../../../shared/jobs.ts";
import { Dates } from "./Dates.tsx";
import { DaysSwitch } from "../DaysSwitch.tsx";
import { KindPick } from "../KindPick.tsx";
import { ActivityPick } from "../ActivityPick.tsx";
import { iconOf } from "../../../shared/activities.ts";
import { LegPick } from "../LegPick.tsx";
import { isFor, legName, moves, stopLegs, type Leg } from "../../../shared/legs.ts";
import { timeline } from "../../../shared/timeline.ts";
import { goneBefore, leavesOn } from "../../../shared/leaving.ts";
import { Credit } from "../Credit.tsx";
import { LeaveBy, LeaveRow } from "../Leaving.tsx";
import { CheckFirst } from "../Warnings.tsx";
import { ownWay } from "../../../shared/travel.ts";
import { FirmOnly, StatusTag, isFirm } from "../Status.tsx";
import { Comments } from "../Comments.tsx";
import { AddCalendar } from "../AddCalendar.tsx";
import { ItemDays } from "../ItemDays.tsx";
import { RideForm, RideLines, RideSheet, RidesFor } from "../RideSheet.tsx";
import { SendDay, SendItem, sendLabel } from "../Sending.tsx";
import { dayMessage, stillSend } from "../../../shared/sending.ts";
import { Btn, Choice, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { changed } from "../../../shared/edits.ts";
import { useOpened } from "../unsaved.ts";
import { CallLink, NumberField, PlaceNumber, useMapNumber } from "../Calling.tsx";

export function Days() {
  const { trip, planner, there } = useTrip();
  const [only, setOnly] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const mixed = trip.items.some((i) => i.day && !isFirm(i));
  // With no dates there are no days yet, so this is where they're agreed on, beside a draft by day number.
  if (!trip.startsOn || !trip.endsOn) return <Dates under={<DaysSwitch on="days" />} />;
  const days = daysBetween(trip.startsOn, trip.endsOn);
  return (
    <>
      <Head title="Day by day"><div className="row"><a className="btn small" href={`#/t/${trip.id}/print/days`}>Print</a><Btn kind="small" onClick={() => setCalendar(true)}>Add to calendar</Btn></div></Head>
      {!planner && !trip.items.some((i) => i.day) && <p>Nothing is planned yet. <a href={`#/t/${trip.id}/ideas`}>Add an idea</a> for something you'd like to do.</p>}
      <DaysSwitch on="days" />
      <StopsHint />
      {mixed && <FirmOnly only={only} onChange={setOnly} />}
      <div className="days">{days.map((d, n) => <Fragment key={d}><StopHeading days={days} at={n} /><DayPlan here={d === there.day && n > 0} day={d} title={weekdayText(d)} past={d < there.day} firm={mixed && only} sleep /></Fragment>)}</div>
      {calendar && <AddCalendar onClose={() => setCalendar(false)} />}
    </>
  );
}

/** A plan by day number, for before there are dates. Picking them turns Day 1 into the first day. */
export function Draft() {
  const { trip, planner, act } = useTrip();
  const [only, setOnly] = useState(false);
  const mixed = trip.items.some((i) => i.draftDay && !isFirm(i));
  if (trip.startsOn) return <Days />;
  // A copy kept on this phone from before doesn't say.
  const count = trip.draftDays ?? 0;
  const days = Array.from({ length: count }, (_, i) => i + 1);
  const setDays = (draftDays: number) => act("PATCH", "", { draftDays });
  return (
    <>
      <Head title="Days">{count > 0 && <a className="btn small" href={`#/t/${trip.id}/print/days`}>Print</a>}</Head>
      <DaysSwitch on="draft" />
      <p className="soft">{count || planner ? "No dates yet. Day 1 becomes the first day of the dates you pick." : "Nothing is drafted yet."}</p>
      {mixed && <FirmOnly only={only} onChange={setOnly} />}
      <div className="days">{days.map((n) => <DayPlan key={n} draft={n} title={`Day ${n}`} firm={mixed && only} />)}</div>
      {planner && <div className="row">
        <Btn onClick={() => setDays(count + 1)}><Icon name="plus" size={20} />Add a day</Btn>
        {count > 0 && !trip.items.some((i) => i.draftDay === count) && <Btn kind="ghost" onClick={() => setDays(count - 1)}>Take off Day {count}</Btn>}
      </div>}
    </>
  );
}

/** One day: a date on the trip, or a day of the draft. */
export function DayPlan({ day = "", draft, title, past, sleep, firm, moves, now, here, ready }: { /** It's tomorrow, and they're getting ready for it: tickets open from here, and what to do before they leave is said above. */ ready?: boolean; /** Opens the page here. */ here?: boolean; day?: string; draft?: number; title: string; past?: boolean; sleep?: boolean; /** Leaves out what isn't firm. */ firm?: boolean; /** Has checking out and arriving among the things that day. */ moves?: boolean; /** The time, when this day is today. */ now?: string }) {
  const { trip, me, planner, today, there } = useTrip();
  const [open, setOpen] = useState<string | null>(null), [job, setJob] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // While the trip is on, the days start at today, with the ones before it above.
  const top = useRef<HTMLElement>(null);
  useEffect(() => { if (here) top.current?.scrollIntoView(); }, []);
  const items = trip.items.filter((i) => (draft ? i.draftDay === draft : i.day === day));
  const [from, to] = day ? [day === trip.startsOn ? undefined : wokeIn(trip, me, day), bedOn(trip, me, day)] : [];
  // The rest of the group's places that night, when it's split.
  const elsewhere = trip.stays.filter((s) => s.booked && s.checkIn && s.checkOut && s.checkIn <= day && day < s.checkOut && s !== to)
    .map((s) => ({ stay: s, here: sleepers(s, trip.people).filter((p) => sleepsOn(p, day) && !nightAboard(trip.items, p, day)) })).filter((e) => e.here.length);
  const shown = trip.items.find((i) => i.id === open);
  // Who's doing what is worked out from the whole day, and only then is anything left out.
  const split = yourDay(items, me, trip.people);
  const [mine, others] = [split.mine, split.others].map((list) => (firm ? list.filter(isFirm) : list));
  const away = !thereOn(me, day) ? (me.arrives && day < me.arrives ? "You're not there yet" : "You've left") : null;
  const moment = day === me.arrives ? "You arrive" : day === me.leaves ? "You leave" : null;
  // Only when the night's place changes. The draft's days have nowhere to sleep.
  const moving = moves && from !== to;
  const landed = landingsOn(trip.items, me, draft ? { draftDay: draft } : { day });
  const going = draft ? [] : continuingOn(trip.items, me, day);
  const ways = draft ? [] : WAYS.map((way) => ownWay(trip, me, way, day)).filter((w) => !!w);
  const leaving = day ? leavesOn(trip.leaves, me.id, day) : [];
  const rows = timeline(mine, moving ? from : undefined, moving ? to : undefined, now ?? null, firm ? landed.filter(isFirm) : landed, firm ? going.filter(isFirm) : going, ways, leaving, day ? jobsOn(trip, me.id, day) : []);
  const change = day ? trip.timeChanges?.find((c) => c.from === day) : undefined;
  const drive = mine.reduce((n, i) => n + (isSkipped(i) ? 0 : (i.driveMinutes ?? 0)), 0);
  const bed = (s: Stay | null | undefined) => (s ? s.address || (s.lat != null ? `${s.lat},${s.lng}` : "") : "");
  // What's on the way to somewhere else isn't a place to be, and nobody drives back to the airport they left from.
  const route = past || !day ? null : dayRoute(bed(from), mine.filter((i) => !isSkipped(i) && !isTravel(i.kind)).map(pointOf), bed(to));
  const waiting = planner ? notPicked(items, trip.people) : [], message = ready ? "" : dayMessage(trip, day, there.day);
  // While the trip is on, something that moved says what it was on the day itself, for whoever goes by that and not by Home.
  const onNow = !!trip.startsOn && !!trip.endsOn && there.day >= trip.startsOn && there.day <= trip.endsOn;
  return (
    <section ref={top} className={`day ${past ? "past" : ""}`}>
      <header><h2>{title}</h2>{drive > 0 && <span className="soft">{driveText(drive)} of driving</span>}</header>
      {day && <DayNote day={day} />}
      {moment && !ways.some((w) => (w.way === "there") === (day === me.arrives)) && <p><b>{moment}</b></p>}
      {change && <p className="note">Times from here are {zoneCity(change.zone)} time.</p>}
      <ul className="rows">
        {away && <li className="line soft">{away}</li>}
        {rows.map((e) => {
          const state = e.next ? "next" : e.done ? "gone" : "";
          if (e.kind === "item") { const i = e.item, aboard = aboardDuring(trip.items, me, trip.people, i), clash = doubleBooked(items, me.id, i); return (
          <li key={i.id} className={state}><button type="button" className={`line ${i.status}`} onClick={() => setOpen(i.id)}>
            <span className={`dot ${i.kind}`}><Icon name={iconOf(i)} size={20} /></span>
            <span className="grow"><b>{i.title}</b><FlightLines item={i} /><RideLines item={i} />{i.lastDay && <span className="soft">{spanText(i, day)}</span>}{i.place && !isTaxi(i.kind) && <span className="soft">{i.place}</span>}<CanCome item={i} />{onNow && wasText(trip.changes, i.id) && <span className="tag no">{wasText(trip.changes, i.id)}</span>}<StatusTag item={i} />{aboard && <span className="tag no">{duringText(aboard.kind)}</span>}{clash.length > 0 && <span className="tag no long">Same time as {names(clash.map((o) => o.title))}</span>}{e.next && <span className="tag next">Next</span>}{needsBooking(i) && <span className="tag no">{bookText(i, today)}</span>}{needsBooking(i) && i.booker && <span className="soft"><Booker item={i} /></span>}</span>
            {i.at && <time>{timeText(i.at)}</time>}
          </button>{(now || ready) && !e.done && <OpenTicket itemId={i.id} />}</li>
          ); }
          if (e.kind === "more") { const i = e.item; return (
          <li key={`more-${i.id}`}><button type="button" className={`line ${i.status}`} onClick={() => setOpen(i.id)}>
            <span className={`dot ${i.kind}`}><Icon name={iconOf(i)} size={20} /></span>
            <span className="grow"><b>{i.title}</b><span className="soft">{spanText(i, day)}</span><StatusTag item={i} /></span>
          </button>{(now || ready) && <OpenTicket itemId={i.id} />}</li>
          ); }
          if (e.kind === "land") { const i = e.item; return (
          <li key={`land-${i.id}`} className={state}><button type="button" className={`line ${i.status}`} onClick={() => setOpen(i.id)}>
            <span className={`dot ${i.kind}`}><Icon name={iconOf(i)} size={20} /></span>
            <span className="grow"><b>{i.to ? `${arrivesWord(i.kind)} in ${i.to}` : arrivesWord(i.kind)}</b><span className="soft">{i.title}</span><StatusTag item={i} />{e.next && <span className="tag next">Next</span>}</span>
            {i.until && <time>{timeText(i.until)}</time>}
          </button>{(now || ready) && !e.done && !rows.some((r) => r.kind === "item" && r.item === i && !r.done) && <OpenTicket itemId={i.id} />}</li>
          ); }
          if (e.kind === "leave") return <LeaveRow key={`leave-${e.leave.itemId}`} leave={e.leave} state={state} next={e.next} onOpen={() => setOpen(e.leave.itemId)} />;
          if (e.kind === "way") { const w = e.own; return (
          <li key={w.way} className={state}><a className="line" href={`#/t/${trip.id}/travel`}>
            <span className="dot"><Icon name="travel" size={20} /></span>
            <span className="grow"><b>{w.title}</b><span className="soft">{w.how}</span>{w.note && <span className="soft">{w.note}</span>}{e.next && <span className="tag next">Next</span>}</span>
            {w.at && <time>{timeText(w.at)}</time>}
          </a></li>
          ); }
          if (e.kind === "job") return <JobRow key={`job-${e.job.id}`} job={e.job} state={state} next={e.next} onOpen={() => setJob(e.job.id)} />;
          const [s, out] = [e.stay, e.kind === "out"];
          const note = out ? (ready ? "" : s.leaveNote) : s.address;
          // Whoever has to leave before then isn't told the later time.
          const at = !out ? s.checkInFrom : goneBefore(leaving, s.checkOutBy) || trip.leaves?.some((l) => l.stayId === s.id && l.day < day && l.who.includes(me.id)) ? "" : s.checkOutBy;
          return <li key={`${e.kind}-${s.id}`} className={state}><a className="line" href={`#/t/${trip.id}/house/${s.id}`}>
            <span className="dot sleep"><Icon name="bed" size={20} /></span>
            <span className="grow"><b>{out ? "Check out of " : "Arrive at "}{s.title}</b>{note && <span className="soft pre">{note}</span>}{e.next && <span className="tag next">Next</span>}</span>
            {at && <time className="edge"><span className="soft">{out ? "by" : "after"}</span> {timeText(at)}</time>}
          </a></li>;
        })}
        {others.map((i) => {
          const at = i.at ? timeText(i.at) : "";
          const why = { before: "Before you get there", after: "After you leave", here: "Not for you" }[awayFor(me, i) ?? "here"];
          return <li key={i.id} className="others"><button type="button" className={`line ${i.status}`} onClick={() => setOpen(i.id)}>
            <span className="grow"><b>{i.title}</b>{i.in.length ? <Whos ids={i.in} className="soft" /> : <span className="soft">{why}</span>}{at && <span className="soft">{at}</span>}<StatusTag item={i} /></span>
            <span className="see">See it</span>
          </button></li>;
        })}
        {sleep && trip.endsOn && day < trip.endsOn && (to || (!past && nowhereToSleep(trip, me, day))) && <li>{to ? <a className="line" href={`#/t/${trip.id}/house/${to.id}`}><span className="dot sleep"><Icon name="bed" size={20} /></span><span className="grow">{from && from !== to ? "Move to " : from ? "Another night at " : "Sleep at "}<b>{to.title}</b></span></a> : <a className="line soft" href={`#/t/${trip.id}/houses`}><span className="dot"><Icon name="bed" size={20} /></span><span className="grow">Nowhere to sleep yet</span></a>}</li>}
        {sleep && elsewhere.map(({ stay: s, here }) => <li key={s.id} className="others"><a className="line" href={`#/t/${trip.id}/house/${s.id}`}><span className="grow"><b>At {s.title}</b><Whos ids={here.map((p) => p.id)} className="soft" /></span><span className="see">See it</span></a></li>)}
        {!sleep && !away && !items.length && !rows.length && <li className="line soft">Nothing planned. Take it slow.</li>}
        {!sleep && !away && items.length > 0 && !rows.length && !others.length && <li className="line soft">Nothing firm yet.</li>}
      </ul>
      {leaving.length > 0 && <Credit />}
      {waiting.length > 0 && <p className="soft">{names(waiting.map((p) => p.name))} {waiting.length === 1 ? "hasn't" : "haven't"} picked yet.</p>}
      {(planner || route || message) && <div className="row links">
        {planner && <Btn kind="ghost" onClick={() => setAdding(true)}><Icon name="plus" size={20} />Add to this day</Btn>}
        {route && <a className="btn ghost" href={route} target="_blank" rel="noreferrer">See the day on a map</a>}
        <SendDay text={message} />
      </div>}
      {shown && <ItemSheet item={shown} onClose={() => setOpen(null)} />}
      {trip.jobs?.filter((j) => j.id === job).map((j) => <JobSheet key={j.id} job={j} onClose={() => setJob(null)} />)}
      {adding && <ItemForm day={day || null} draft={draft} onClose={() => setAdding(false)} />}
    </section>
  );
}

/** Everything about one thing on the plan. A taxi or rideshare has a sheet of its own. */
export function ItemSheet(on: { item: Item; onClose: () => void }) {
  return isTaxi(on.item.kind) ? <RideSheet {...on} /> : <PlanSheet {...on} />;
}
/** With what you'd need standing outside it. */
function PlanSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const { trip, planner, me, there } = useTrip();
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false), [cant, setCant] = useState(false), [sending, setSending] = useState(false);
  // Looking at it is what clears it, so it's kept from when this was opened.
  const [was] = useState(() => wasText(trip.changes, item.id));
  const papers = ticketsOn(trip, { itemId: item.id }), tickets = papers.length;
  useSawNews([item.id, ...papers.map((t) => t.id)]);
  if (editing) return <ItemForm item={item} day={item.day} draft={item.draftDay} onClose={() => setEditing(false)} />;
  if (moving) return <MoveDay item={item} onClose={() => setMoving(false)} />;
  if (cant) return <CantBook item={item} onClose={() => setCant(false)} />;
  if (sending) return <SendItem item={item} onClose={() => setSending(false)} />;
  const mine = planner || (isIdea(item) && item.addedBy === me.id), at = pointOf(item);
  // Whoever is booking it has the number in the card about that.
  const phone = stillToBook(item, there.day) && (planner || item.booker === me.id) ? "" : item.phone;
  return (
    <Sheet title={item.title} unsaved={false} onClose={onClose}>
      <div>{item.day && <p><b>{weekdayText(item.day)}</b></p>}{item.lastDay && <p>{spanText(item, item.day!)}</p>}{item.draftDay && <p><b>Day {item.draftDay}</b></p>}{isTravel(item.kind) ? <FlightLines item={item} leaves block /> : item.at && <p>{timeText(item.at)}{item.until && !item.lastDay ? ` to ${timeText(item.until)}` : ""}</p>}{item.driveMinutes ? <p>{driveText(item.driveMinutes)} of driving</p> : null}<CanCome item={item} /><StatusTag item={item} /></div>
      {was && <p><span className="tag no">{was}</span></p>}
      <LeaveBy item={item} />
      <RidesFor item={item} />
      {stillSend(item, there.day) && <div className="row links"><Btn kind="ghost" onClick={() => setSending(true)}><Icon name="share" size={20} />{sendLabel(item)}</Btn></div>}
      {stillToBook(item, there.day) && <BookIt item={item} onCant={() => setCant(true)} />}
      {tickets > 0 && <section className="stack tight"><h2>Tickets</h2><TicketRows on={{ itemId: item.id }} /><AddTicket on={{ itemId: item.id }} label="Add a ticket or PDF" /></section>}
      {item.note && <p className="pre">{item.note}</p>}
      {item.confirmation && <p>Confirmation number<br /><b className="code">{item.confirmation}</b></p>}
      {(at || phone) && <div className="stack tight">{item.place && <p>{item.place}</p>}{phone && <PlaceNumber phone={phone} />}<div className="row">{at && <><a className="btn" href={isMapLink(item.url) ? item.url : mapOf(item.place)} target="_blank" rel="noreferrer">See it on a map</a><a className="btn" href={directions(at)} target="_blank" rel="noreferrer">Directions</a></>}{phone && <CallLink phone={phone} name={item.title} />}</div></div>}
      {item.url && !(at && isMapLink(item.url)) && <a href={item.url} target="_blank" rel="noreferrer">Open {site(item.url)}</a>}
      <Coming item={item} />
      {!tickets && !isIdea(item) && <AddTicket on={{ itemId: item.id }} label="Add a ticket or PDF" kind="ghost" />}
      {planner && trip.people.length > 1 && <ForOthers item={item} />}
      {isIdea(item) && item.addedBy && <p className="soft"><Who id={item.addedBy} />'s idea</p>}
      <Comments talk={item.talk} about={{ itemId: item.id }} placeholder="e.g. mornings are better" />
      {mine && <div className="row"><Btn onClick={() => setEditing(true)}>{!isIdea(item) ? "Change this" : planner ? "Put it on a day, or change it" : "Change this"}</Btn>{planner && !isIdea(item) && <Btn onClick={() => setMoving(true)}>Move to another day</Btn>}</div>}
    </Sheet>
  );
}

export function Coming({ item }: { item: Item }) {
  const { trip, me, act } = useTrip();
  const mine = item.in.includes(me.id) ? true : item.out.includes(me.id) ? false : null;
  const say = (coming: boolean) => act("PUT", `/items/${item.id}/coming`, { coming: mine === coming ? null : coming });
  return (
    <div className="stack tight">
      <div className="choice"><button type="button" aria-pressed={mine === true} onClick={() => say(true)}>I'm in</button><button type="button" aria-pressed={mine === false} onClick={() => say(false)}>Not for me</button></div>
      {doubleBooked(trip.items, me.id, item).map((o) => <div key={o.id} className="note off"><p>You're also in for <b>{o.title}</b>, which starts at {timeText(o.at!)}.</p><Btn kind="small" onClick={() => act("PUT", `/items/${o.id}/coming`, { coming: false })}>Take me off {o.title}</Btn></div>)}
      {item.in.length > 0 && (item.in.length === trip.people.length ? <p className="soft">In: everyone</p> : <div className="soft whos"><span>In:</span>{item.in.map((p) => <Who key={p} id={p} />)}</div>)}
    </div>
  );
}

/** A planner saying it for someone who told them, or who doesn't use the app. */
function ForOthers({ item }: { item: Item }) {
  const { trip, me, act } = useTrip();
  const [open, setOpen] = useState(false);
  if (!open) return <Btn kind="ghost" onClick={() => setOpen(true)}>Pick for someone else</Btn>;
  return (
    <div className="stack tight">
      {trip.people.filter((p) => p.id !== me.id).map((p) => {
        const theirs = item.in.includes(p.id) ? true : item.out.includes(p.id) ? false : null;
        const say = (coming: boolean) => act("PUT", `/items/${item.id}/coming`, { coming: theirs === coming ? null : coming, person: p.id });
        return <div key={p.id} className="field" role="group" aria-label={p.name}><span className="label"><Who id={p.id} /></span><div className="choice"><button type="button" aria-pressed={theirs === true} onClick={() => say(true)}>In</button><button type="button" aria-pressed={theirs === false} onClick={() => say(false)}>Not in</button></div></div>;
      })}
    </div>
  );
}

/** What an added thing came from: an email that was sent in, and what was read from it, when anything was. */
export interface FromEmail { id: string; by: string; files: SentIn["files"]; start?: PlanDraft }

/** Adds something, or changes it. With no day it's an idea. */
export function ItemForm({ item, day, draft, kind: first = "do", leg: asked, from, onClose }: { item?: Item; day: string | null; draft?: number | null; /** What a new one starts as. */ kind?: ItemKind; /** The leg it's being added for. */ leg?: Leg; from?: FromEmail; onClose: () => void }) {
  const { trip, planner, act } = useTrip();
  // Something new can start from what was read out of an email.
  const was = item ?? from?.start;
  const legs = stopLegs(trip.stops, trip.endsOn);
  // The leg it's for: the one asked for, or the one its day and places fit. What comes from an email says its own.
  const [legKey, setLegKey] = useState(() => asked?.key ?? (from || (item && !item.day) ? "" : (legs.find((l) => isFor(l, { kind: was && moves(was.kind) ? was.kind : "drive", day: day ?? "", from: was?.from ?? "", to: was?.to ?? "", at: was?.at ?? null, until: was?.until ?? null, daysLater: item?.daysLater ?? 0 }))?.key ?? "")));
  // A new one for a leg starts between its places.
  const [starts] = useState(() => (item || from ? undefined : legs.find((l) => l.key === legKey)));
  const [typed, setF] = useState({ status: item?.status ?? ("firm" as Status), kind: was?.kind ?? first, activity: item?.activity ?? null, title: was?.title ?? "", day: day ?? "", draft: draft ? String(draft) : "", at: was?.at ?? "", until: was?.until ?? "", place: was?.place ?? "", note: was?.note ?? "", url: was?.url ?? "", confirmation: was?.confirmation ?? "", phone: was?.phone ?? "", book: item?.book ?? false, bookBy: item?.bookBy ?? "", drive: item?.driveMinutes == null ? "" : String(item.driveMinutes), from: was?.from ?? starts?.from ?? "", to: was?.to ?? starts?.to ?? "", airline: was?.airline ?? "", flightNumber: was?.flightNumber ?? "", lastDay: was?.lastDay ?? "" });
  const leg = planner && moves(typed.kind) && (typed.day || !item) ? legs.find((l) => l.key === legKey) : undefined;
  // Its name follows the leg until someone types one.
  const auto = leg ? legName(typed.kind, typed.from || leg.from, typed.to || leg.to) : "";
  const [named, setNamed] = useState(() => !!was?.title && was.title !== auto);
  const f = { ...typed, title: leg && !named ? auto : typed.title };
  const pickLeg = (key: string) => {
    const next = legs.find((l) => l.key === key);
    // What the last leg filled in goes with it. What someone typed stays.
    const kept = (v: string, was: string | undefined) => (v === was ? "" : v);
    setLegKey(key);
    setF(next ? { ...f, day: next.day, from: next.from || kept(f.from, leg?.from), to: next.to || kept(f.to, leg?.to) } : f);
  };
  // Picked for them while the times say it, until they pick.
  const [later, setLater] = useState<number | null>(item ? endsAfter(item) : (from?.start?.daysLater ?? null));
  const [more, setMore] = useState(!!(was?.url || was?.confirmation || item?.driveMinutes || was?.until));
  // Only what's picked here is sent, so somebody else's answer about another pet stays.
  const [petsSaid, setPetsSaid] = useState<Record<string, "yes" | "no" | "unknown">>({});
  const [who, setWho] = useState(from?.start?.people ?? []);
  const [keep, setKeep] = useState(() => worthKeeping(from?.files ?? []));
  const said = from?.start?.day;
  const outside = said && trip.startsOn && trip.endsOn && (said < trip.startsOn || said > trip.endsOn) ? said : null;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  // A link from a maps app fills in the rest, whichever of the three it's pasted into. What someone typed stays.
  const paste = (k: "title" | "place" | "url") => (e: { target: { value: string } }) => {
    const found = placeFrom(e.target.value);
    if (!found) return set(k)(e);
    setMore(true);
    if (!f.title || k === "title") setNamed(true);
    setF({ ...f, url: found.url, title: (k === "title" ? "" : f.title) || found.name, place: (k === "place" ? "" : f.place) || found.address });
  };
  const map = useMapNumber((next) => setF((now) => ({ ...now, phone: next(now.phone) })));
  const found = (at: Found) => {
    if (!f.title && at.named) setNamed(true);
    setF({ ...f, place: at.whole, title: f.title || (at.named ? at.name : "") });
    map.ask(at);
  };
  const idea = !f.day && !f.draft;
  // Without dates a planner places things by the draft's day instead.
  const drafting = planner && !trip.startsOn && (trip.draftDays ?? 0) > 0;
  const daysLater = later ?? endsAfter({ kind: "drive", at: f.at || null, until: f.until || null });
  const { drive, draft: draftDay, from: leaving, to, airline, flightNumber, lastDay, ...shared } = f;
  const pets = trip.pets ?? [], canCome = (id: string) => petsSaid[id] ?? item?.pets?.[id] ?? "unknown";
  const body = {
    ...shared, pets: petsSaid, status: idea ? "firm" : f.status, book: f.book && f.kind !== "drive", driveMinutes: drive ? Number(drive) : null,
    lastDay: f.day && !isTravel(f.kind) ? lastDay || null : null,
    activity: f.kind === "do" ? f.activity : null,
    // Something that isn't a flight has none of these.
    ...(isTravel(f.kind) ? { from: leaving, to, airline, flightNumber, daysLater } : {}),
    ...(trip.startsOn ? {} : { draftDay: draftDay ? Number(draftDay) : null }),
  };
  const [opened] = useOpened(body);
  const [, edited] = useOpened({ f, later, who, keep, petsSaid });
  const save = async () => {
    const sent = from && { sent: { id: from.id, draft: from.start?.id, keep }, who };
    if (await act(item ? "PATCH" : "POST", item ? `/items/${item.id}` : "/items", item ? changed(opened, body, [["day", "lastDay", "draftDay"], ["at", "until", "daysLater"]]) : { ...body, ...sent }, item ? "Saved" : "Added")) onClose();
  };
  const booked = isTravel(f.kind) || f.kind === "car";
  const travelling = !idea && isTravel(f.kind);
  const flying = f.kind === "flight";
  // What's typed here is still here when they come back from it.
  if (isTaxi(f.kind)) return <RideForm start={trip.startsOn ? { day: f.day } : { draft: Number(f.draft) || 1 }} onBack={() => setF({ ...f, kind: "flight" })} onClose={onClose} />;
  return (
    <Sheet title={from ? `Sent in by ${from.by}` : item ? "Change this" : day ? `Add to ${weekdayText(day)}` : draft ? `Add to Day ${draft}` : "Add an idea"} unsaved={edited} onClose={onClose}>
      {!idea && (
        <KindPick value={f.kind} taxi={!item && !from} onChange={(kind) => setF({ ...f, kind, title: named || moves(kind) ? f.title : "" })}>
          {planner && legs.length > 0 && <LegPick legs={legs} value={leg?.key ?? ""} onChange={pickLeg} />}
        </KindPick>
      )}
      {idea && <Choice value={f.kind} options={[["do", "Something to do"], ["eat", "Somewhere to eat"]]} onChange={(kind) => setF({ ...f, kind })} />}
      {(!leg || named) && <Field label="Name" value={f.title} onChange={(e) => { setNamed(true); paste("title")(e); }} placeholder={{ do: "e.g. Boat tour of the fjord", eat: "e.g. Fish and chips by the harbor", drive: "e.g. Drive up the coast", flight: "e.g. Fly to Gull Cove, AC 123", train: "e.g. Night train to the coast", bus: "e.g. Bus to the old town", boat: "e.g. Ferry to the island", car: "e.g. Pick up the car", taxi: "", other: "e.g. Laundry" }[f.kind]} />}
      {f.kind === "do" && <ActivityPick title={f.title} value={f.activity} onChange={(activity) => setF({ ...f, activity })} />}
      {planner && trip.startsOn && trip.endsOn && <ItemDays first={trip.startsOn} last={trip.endsOn} day={f.day} lastDay={f.lastDay} runs={!isTravel(f.kind)} onChange={(day, lastDay) => setF({ ...f, day, lastDay })} />}
      {drafting && <label className="field"><span className="label">Day (optional)</span><select value={f.draft} onChange={set("draft")}><option value="">No day, keep it as an idea</option>{Array.from({ length: trip.draftDays }, (_, i) => <option key={i} value={i + 1}>Day {i + 1}</option>)}</select></label>}
      {travelling && <>
        {(!leg?.from || f.from !== leg.from || !leg.to || f.to !== leg.to) && <div className="two">
          {(!leg?.from || f.from !== leg.from) && <Field label="From" optional value={f.from} onChange={set("from")} placeholder={flying ? "e.g. Halifax (YHZ)" : "e.g. Halifax"} />}
          {(!leg?.to || f.to !== leg.to) && <Field label="To" optional value={f.to} onChange={set("to")} placeholder={flying ? "e.g. Las Vegas (LAS)" : "e.g. Gull Cove"} />}
        </div>}
        <div className="two"><Field label={flying ? "Airline" : "Company"} optional value={f.airline} onChange={set("airline")} placeholder={flying ? "e.g. Air Canada" : "e.g. Gull Cove Lines"} /><Field label={flying ? "Flight number" : "Number"} optional value={f.flightNumber} onChange={set("flightNumber")} placeholder={flying ? "e.g. AC 123" : "e.g. 42"} /></div>
      </>}
      {!idea && <div className="two"><Field label={travelling ? "Leaves" : "Starts"} optional type="time" value={f.at} onChange={set("at")} />{(more || booked) && <Field label={travelling ? `${arrivesWord(f.kind)}s` : "Ends"} optional type="time" value={f.until} onChange={set("until")} />}</div>}
      {travelling && <><Choice label={`Which day does it ${arrivesWord(f.kind).toLowerCase()}?`} value={daysLater} options={[[0, "Same day"], [1, "Next day"], [2, "2 days later"]]} onChange={setLater} /><p className="hint">Times are the clock at each {flying ? "airport" : "end"}.{f.day && daysLater > 0 ? ` It ${arrivesWord(f.kind).toLowerCase()}s ${weekdayText(addDays(f.day, daysLater))}.` : ""}</p></>}
      {planner && !idea && <div className="firmness"><Choice label="How firm is it?" value={f.status} options={STATUSES.map((s) => [s, STATUS_NAMES[s]] as const)} onChange={(status) => setF({ ...f, status })} /></div>}
      {planner && f.kind !== "drive" && <Choice label="Does it need booking?" value={f.book ? "yes" : "no"} options={[["no", "No, or it's booked"], ["yes", "Still to book"]]} onChange={(v) => setF({ ...f, book: v === "yes" })} />}
      {planner && f.book && f.kind !== "drive" && <Field label="Book it by" type="date" optional value={f.bookBy} onChange={set("bookBy")} />}
      <PlaceField label="Where" optional day={f.day} value={f.place} onType={paste("place")} onPick={found} placeholder="e.g. Blue Door Bakery, Gull Cove" hint={isMapLink(f.url) && !f.place ? "The map link is saved. It doesn't say the name, so type it here too." : "A name and a town, or an address. You can paste a link from a maps app too."} />
      {(f.kind !== "drive" || f.phone) && <NumberField optional value={f.phone} from={map.from} onChange={set("phone")} />}
      <CanComeFields pets={pets} value={canCome} onChange={(id, v) => setPetsSaid({ ...petsSaid, [id]: v })} />
      <Field label="Note" area optional value={f.note} onChange={set("note")} placeholder="e.g. Bring a warm coat" />
      {more || booked ? <>
        {!idea && <Field label="Confirmation number" optional value={f.confirmation} onChange={set("confirmation")} placeholder="e.g. AB12CD" />}
        <Field label="Link" optional inputMode="url" value={f.url} onChange={paste("url")} placeholder="e.g. boattours.ca" />
        {!idea && <Field label="Minutes of driving" optional inputMode="numeric" value={f.drive} onChange={(e) => setF({ ...f, drive: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 45" />}
      </> : <Btn kind="ghost" onClick={() => setMore(true)}>{idea ? "Add a link" : "Add a link, a confirmation number or driving time"}</Btn>}
      {outside && <p className="note">The email says {dayText(outside)}, which isn't one of the trip's days.</p>}
      {from && <div className="field" role="group" aria-label="Who's on it?"><span className="label">Who's on it?</span><div className="choice wrap">{trip.people.map((p) => <button type="button" key={p.id} aria-pressed={who.includes(p.id)} onClick={() => setWho(who.includes(p.id) ? who.filter((x) => x !== p.id) : [...who, p.id])}><Who id={p.id} /></button>)}</div></div>}
      {from && <KeepFiles files={from.files} kept={keep} onChange={setKeep} who={who.length === 1 ? who[0] : null} />}
      {planner && !idea && <CheckFirst id={item?.id} body={from ? { ...body, who } : body} />}
      <Btn kind="main" onClick={save}>{item ? "Save" : from ? (idea ? "Add to Ideas" : "Add to the plan") : "Add"}</Btn>
      {item && <Remove label="Delete it" sure={`Delete "${item.title}"${ticketsOn(trip, { itemId: item.id }).length ? " and its tickets" : ""} for everyone?`} onRemove={async () => { if (await act("DELETE", `/items/${item.id}`, undefined, "Deleted")) onClose(); }} />}
    </Sheet>
  );
}
