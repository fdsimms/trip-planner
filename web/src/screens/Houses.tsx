import { Whos } from "../Who.tsx";
import { Fragment, useState, type ReactNode } from "react";
import { useSawNews } from "../NewNews.tsx";
import { AddTicket, TicketRows } from "../Tickets.tsx";
import { ticketsOn } from "../../../shared/tickets.ts";
import { wantsAt } from "../../../shared/wants.ts";
import { AskToShow, OnlyPlanners } from "../ShowIt.tsx";
import type { Person, Stay } from "../../../shared/types.ts";
import { refundShort } from "../../../shared/refunds.ts";
import { dayText, rangeText, runs } from "../../../shared/dates.ts";
import { compareCells, partTitle, bookedOn, KIND_TEXT } from "../../../shared/parts.ts";
import { asked, isAsked, usesApp } from "../../../shared/asked.ts";
import { money, petCell, type Cell } from "../../../shared/parts.ts";
import { petDoubts, petGroups, petNames, petsWith } from "../../../shared/pets.ts";
import { PetsHere } from "../PetRules.tsx";
import { ANSWERS, everyoneHappy, nightNow, noBedFrom, ownStanding, partsFor, share, sleepers, standing, stayOn, staysHere, type Standing } from "../../../shared/rules.ts";
import { timeText, directions, go, nameOf, names, send, site, useTrip } from "../ctx.ts";
import { Btn, Head, Icon, Nothing, Sheet } from "../ui.tsx";
import { plannedLines, type PlannedLine } from "../../../shared/costs.ts";
import { CostSheet } from "./Costs.tsx";
import { AroundArt, Face } from "../art.tsx";
import { linkFor } from "./People.tsx";
import { answeredFor } from "../Answers.tsx";
import { Comments } from "../Comments.tsx";
import { leaveTo } from "../nav.ts";
import { CallLink, PlaceNumber } from "../Calling.tsx";

export const photoUrl = (trip: string, id: string) => `/api/trips/${trip}/photos/${id}`;
export function Cover({ stay }: { stay: Stay }) {
  const { trip } = useTrip();
  const p = stay.photos.find((x) => x.kind === "road") ?? stay.photos.find((x) => x.kind === "above") ?? stay.photos.find((x) => x.kind === "listing");
  return <div className="cover">{p ? <img src={photoUrl(trip.id, p.id)} alt={`The outside of ${stay.title}`} loading="lazy" /> : <AroundArt around={stay.around} scene={trip.scene} />}</div>;
}
const roomOf = (s: Stay, me: string) => s.rooms.find((r) => r.people.includes(me)) ?? null;

export function Houses() {
  const { trip, me, planner } = useTrip();
  const T = `#/t/${trip.id}`;
  const booked = trip.stays.filter((s) => s.booked).sort((a, b) => (a.checkIn ?? "").localeCompare(b.checkIn ?? ""));
  const ideas = trip.stays.filter((s) => !s.booked);
  const add = <a className="btn small dark" href={`${T}/edit/new`}><Icon name="plus" size={20} />Add</a>;
  const card = (s: Stay) => {
    const left = s.shown && isAsked(me) && staysHere(s, me) ? ownStanding(s, me).left.length : 0;
    return (
      <li key={s.id}><a className="house" href={`${T}/house/${s.id}`}><Cover stay={s} /><div>
        <h3>{s.title}</h3>
        {KIND_TEXT[s.kind] && <p>{KIND_TEXT[s.kind]}</p>}
        {s.town && <p>{s.town}</p>}
        {bookedOn(s) && <p className="soft">{s.booked ? "Booked" : "Listed"} on {bookedOn(s)}</p>}
        {s.checkIn && s.checkOut && <p className="soft">{rangeText(s.checkIn, s.checkOut)}</p>}
        {(s.who.length > 0 || !staysHere(s, me)) && <p className="soft">{stayingText(s, trip.people, me)}</p>}
        {!s.shown ? <span className="tag">Only planners see this</span> : left ? <span className="tag you">Waiting for you</span> : null}
      </div></a></li>
    );
  };
  return (
    <>
      <Head title="Stays">{planner && add}</Head>
      {!trip.stays.length && <Nothing title="No places to stay yet"><p>{planner ? "Add one you've booked, or one you're thinking about." : "You'll see them here as soon as there's one to look at."}</p>{planner && <a className="btn main" href={`${T}/edit/new`}>Add a place</a>}</Nothing>}
      {booked.length > 0 && <section><h2>Booked</h2><ul className="grid">{booked.map(card)}</ul></section>}
      {ideas.length > 0 && <section><h2>Thinking about</h2><ul className="grid">{ideas.map(card)}</ul></section>}
      {rivals(trip.stays.filter((s) => staysHere(s, me))).map((g) => <Compare key={g[0].id} stays={g} />)}
      {trip.stays.length > 0 && isAsked(me) && <a href={`${T}/wants`}>Change what you want in a place to stay</a>}
    </>
  );
}

const stayingText = (s: Stay, people: Person[], me: Person) => {
  if (staysHere(s, me)) return "You're staying here";
  const here = sleepers(s, people).map((p) => p.name);
  return !here.length ? "Nobody is picked to stay here" : `${names(here)} ${here.length === 1 ? "is" : "are"} staying here`;
};

/** Houses for the same nights, together. Comparing Tuesday's house with Friday's would only be noise. */
function rivals(stays: Stay[]): Stay[][] {
  const clash = (a: Stay, b: Stay) => !a.checkIn || !a.checkOut || !b.checkIn || !b.checkOut || (a.checkIn < b.checkOut && b.checkIn < a.checkOut);
  const left = [...stays];
  const out: Stay[][] = [];
  for (const s of stays.filter((x) => !x.booked)) {
    if (!left.includes(s)) continue;
    const group = left.filter((x) => x === s || clash(x, s));
    group.forEach((x) => left.splice(left.indexOf(x), 1));
    if (group.length > 1) out.push(group);
  }
  return out;
}

const ROWS = [["around", "Around it"], ["neighbors", "Nearest house"], ["spot", "Exact address"], ["steps", "Steps to your bed"], ["shower", "Shower"], ["cost", "Cost for you"], ["cancel", "Money back"]] as const;
function Compare({ stays }: { stays: Stay[] }) {
  const { trip, me } = useTrip();
  // Whether their own pet can stay, after where it is.
  const pets = petGroups(petsWith(trip.pets, [me])), cells = stays.map((s) => compareCells(s, roomOf(s, me.id), wantsAt(me.wants, s, trip.stops), share(s, trip.people, me.id)));
  return (
    <section>
      <h2>Compared for you</h2>
      <p><mark>Yellow</mark> isn't what you asked for. <mark className="unknown">Gray</mark> means we don't know yet.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Places compared"><table>
        <thead><tr><td />{stays.map((s) => <th key={s.id} scope="col"><a href={`#/t/${trip.id}/house/${s.id}`}>{s.title}</a></th>)}</tr></thead>
        <tbody>{ROWS.map(([k, label]) => <Fragment key={k}>{k === "steps" && pets.map((g) => <Row key={g.key} label={petNames(g.pets)} stays={stays} cells={stays.map((s) => petCell(s, g))} />)}<Row label={label} stays={stays} cells={cells.map((c) => c[k])} /></Fragment>)}</tbody>
      </table></div>
    </section>
  );
}

const Row = ({ label, stays, cells }: { label: string; stays: Stay[]; cells: Cell[] }) => <tr><th scope="row">{label}</th>{cells.map((c, i) => <td key={stays[i].id} className={`pre ${c.flag ?? ""}`}>{c.text}</td>)}</tr>;

/** Everything needed to get in the door, for the night it's needed, or that there's no door to get in at. */
export function Tonight() {
  const { trip, me, planner, there } = useTrip();
  const night = nightNow(trip, me, there);
  const s = stayOn(trip.stays, night, me);
  if (!s) {
    const [run] = runs(noBedFrom(trip, me, night));
    // A trip with no places at all isn't using this for where to sleep.
    if (!trip.stays.length || run?.from !== night) return null;
    const planners = trip.people.filter((p) => p.planner).map((p) => p.name);
    return <section className="call"><h2>Nowhere to sleep tonight</h2>
      <p>Nothing is booked for {run.from === run.to ? "tonight" : `the nights of ${rangeText(run.from, run.to)}`}.{!planner && ` ${names(planners)} can add a place.`}</p>
      <a className="btn dark" href={`#/t/${trip.id}/${planner ? "edit/new" : "houses"}`}>{planner ? "Add a place to stay" : "See the places to stay"}</a>
    </section>;
  }
  return <section className="call calm"><h2>Tonight: {s.title}</h2><Arriving stay={s} /></section>;
}
/** When to be there and when to be out, on the place's page. */
function Times({ stay: s }: { stay: Stay }) {
  return <>
    {s.checkInFrom && <p>Check in from {timeText(s.checkInFrom)}</p>}
    {s.checkOutBy && <p>Check out by {timeText(s.checkOutBy)}</p>}
    {s.leaveNote && <p className="pre"><b>Before you leave</b><br />{s.leaveNote}</p>}
  </>;
}
function Arriving({ stay: s }: { stay: Stay }) {
  const place = s.address || (s.lat != null ? `${s.lat},${s.lng}` : "");
  return (
    <div className="stack tight">
      {s.address && <p>{s.address}</p>}
      {s.doorCode && <p>Door or lockbox code<br /><b className="code">{s.doorCode}</b></p>}
      {s.arriveNote && <p className="pre">{s.arriveNote}</p>}
      {s.phone && <PlaceNumber phone={s.phone} />}
      {s.confirmation && <p>Confirmation number<br /><b className="code">{s.confirmation}</b></p>}
      <TicketRows on={{ stayId: s.id }} />
      {(place || s.phone) && <div className="row">{place && <a className="btn dark" href={directions(place)} target="_blank" rel="noreferrer">Directions</a>}{s.phone && <CallLink phone={s.phone} name={s.title} kind="lined" />}</div>}
    </div>
  );
}

/** What counts of someone's answers. */
const said = (s: Stay, p: Person) => s.answers.filter((a) => a.personId === p.id && !a.stale);
/** Under a name, for a planner: whose answers those are when they aren't all that person's own. */
function WhoSaid({ stay: s, person: p }: { stay: Stay; person: Person }) {
  const { trip, me } = useTrip();
  const given = said(s, p).filter((a) => a.by), by = [...new Set(given.map((a) => a.by!))];
  if (!by.length) return null;
  return <><span className="soft">{by.length === 1 && by[0] === me.id ? "You" : names(by.map((x) => (x === me.id ? "you" : nameOf(trip, x))))} answered{given.length < partsFor(s, p.id).length ? ` ${given.length} of the parts` : ""}</span>{s.keysFor?.[p.id] && !standing(s, p).left.length && <a href={`#/t/${trip.id}/look/${s.id}/${p.id}`}>Change the answers</a>}</>;
}

/** Somebody who has parts left, for a planner: what's wrong so far goes in the one box with what to do about it (the owner's pick, 31 December 2026, over a yellow box under it). */
function Unfinished({ stay: s, standing: o, children }: { stay: Stay; standing: Standing<Person>; children: ReactNode }) {
  const parts = partsFor(s, o.person.id).length, done = parts - o.left.length;
  // The line under their name already says how many, when all of them were answered by somebody else.
  const counted = said(s, o.person).filter((a) => a.by).length === done && done > 0;
  return (
    <div className="strip stacked">
      {!counted && <span>{done} of {parts} parts</span>}
      {o.worries.map((w) => <div key={w.part} className="worry"><span>{w.part === "room" ? "Bedroom" : w.part === "pets" ? "Pet" : partTitle(w.part)}</span><b className={`tag ${w.answer}`}>{ANSWERS[w.answer]}</b>{w.note && <p>"{w.note}"</p>}</div>)}
      <span className="row">{children}</span>
    </div>
  );
}

/** `ask` is for coming here right after it was marked as booked. */
export function HousePage({ id, ask = false }: { id: string; ask?: boolean }) {
  const { trip, me, planner, act, say } = useTrip();
  const s = trip.stays.find((x) => x.id === id);
  const [asking, setAsking] = useState(ask);
  const [sure, setSure] = useState(false);
  const [paying, setPaying] = useState<PlannedLine | null>(null);
  useSawNews([id, ...ticketsOn(trip, { stayId: id }).map((t) => t.id)]);
  if (!s) return <Nothing title="That place isn't here anymore"><a className="btn" href={`#/t/${trip.id}/houses`}>See the places</a></Nothing>;
  const T = `#/t/${trip.id}`;
  const mine = ownStanding(s, me);
  const inIt = staysHere(s, me), part = share(s, trip.people, me.id);
  const lines = plannedLines(trip).filter((l) => l.stayId === s.id), [unpaid, petFee] = [false, true].map((fee) => lines.find((l) => l.petFee === fee));
  const paid = trip.costs.some((c) => c.stayId === s.id && !c.petFee), doubts = petDoubts(s, sleepers(s, trip.people), trip.pets, me.id);
  const toAnswer = inIt && s.shown && isAsked(me);
  const forMe = s.answers.find((a) => a.personId === me.id && a.by && !a.stale);
  const others = asked(sleepers(s, trip.people)).map((p) => standing(s, p));
  const forThem = answeredFor(trip, others.flatMap((o) => said(s, o.person)));
  const happy = everyoneHappy(s, sleepers(s, trip.people));
  const unfinished = others.filter((o) => o.left.length).map((o) => o.person.name);
  const worried = others.filter((o) => o.worries.length).map((o) => o.person.name);
  const book = async () => { if (await act("PATCH", `/stays/${s.id}`, { booked: true }, "Marked as booked")) { setSure(false); setAsking(true); } };
  const remind = (o: (typeof others)[number]) => send(`Hi ${o.person.name}! Could you look at ${s.title}${s.answerBy ? ` by ${dayText(s.answerBy)}` : ""}? It takes a few minutes: ${linkFor(o.person.token!)}`, say);
  return (
    <>
      <Head title={s.title} sub={s.town} back={`${T}/houses`} />
      <div className="split"><div className="stack">
        <Cover stay={s} />
        <div>{KIND_TEXT[s.kind] && <p>{KIND_TEXT[s.kind]}</p>}<p><b>{s.booked ? "Booked" : "Not booked"}</b></p>{bookedOn(s) && <p>{s.booked ? "Booked" : "Listed"} on {bookedOn(s)}</p>}{s.checkIn && s.checkOut && <p>{rangeText(s.checkIn, s.checkOut)}</p>}{(s.who.length > 0 || !inIt) && <p><b>{stayingText(s, trip.people, me)}</b></p>}{s.totalCents != null && <p>{money(s.totalCents, s.currency)} in all</p>}{paid && <p>{unpaid ? `${money(unpaid.paid, s.currency)} is paid already` : "It's all paid"}</p>}{inIt && part && part.cents !== s.totalCents && <p>Your part is {money(part.cents, s.currency)}</p>}{refundShort(s) && <p className="soft pre">{refundShort(s)}</p>}</div>
        {planner && unpaid && <Btn onClick={() => setPaying(unpaid)}>Add what was paid</Btn>}
        {toAnswer && mine.left.length > 0 && <div className="call"><h2>{mine.left.length === partsFor(s, me.id).length ? "Look at it one part at a time" : `${mine.left.length} ${mine.left.length === 1 ? "part" : "parts"} left to look at`}</h2><p>{s.answerBy ? `Please answer by ${dayText(s.answerBy)}.` : "It takes a few minutes."}</p>{forMe && <p>{nameOf(trip, forMe.by!)} answered for you. Your own answers count instead, once you've looked.</p>}<a className="btn dark" href={`${T}/look/${s.id}`}>Look around</a></div>}
        <PetsHere stay={s} fee={petFee} onPay={setPaying} />
        {(s.booked || ticketsOn(trip, { stayId: s.id }).length > 0) && <section><h2>Getting in and out</h2><div className="stack tight">{s.booked && <Times stay={s} />}<Arriving stay={s} /><AddTicket on={{ stayId: s.id }} label="Add a PDF or picture" /></div></section>}
        {s.rooms.some((r) => r.people.length) && <section><h2>Who sleeps where</h2><ul className="rows">{s.rooms.map((r) => <li key={r.id} className="line"><span className="grow"><b>{r.name}</b>{r.bed && <span className="soft">{r.bed}</span>}{r.people.length ? <Whos ids={r.people} you="You" className="soft" /> : <span className="soft">Nobody yet</span>}</span></li>)}</ul></section>}
        {s.phone && !s.booked && !ticketsOn(trip, { stayId: s.id }).length && <div className="stack tight"><PlaceNumber phone={s.phone} /><div className="row"><CallLink phone={s.phone} name={s.title} /></div></div>}
        {s.url && <a href={s.url} target="_blank" rel="noreferrer">See the listing on {site(s.url)}</a>}
      </div><div className="stack">
        {toAnswer && !mine.left.length && (<section><h2>What you said</h2><ul className="rows">{s.answers.filter((a) => a.personId === me.id).map((a) => <li key={a.part} className="line"><span className="grow">{partTitle(a.part)}</span><b className={`tag ${a.answer}`}>{ANSWERS[a.answer]}</b></li>)}</ul><a className="btn" href={`${T}/look/${s.id}`}>Look again, or change an answer</a></section>)}
        {s.shown && <Comments key={s.id} talk={s.talk} about={{ stayId: s.id }} placeholder="e.g. I love the porch" />}
        {planner && s.shown && <section>
          <h2>Everyone's answers</h2>
          <ul className="rows">{others.map((o) => (
            <li key={o.person.id} className="looker"><div className="line"><Face person={o.person} />
              <span className="grow"><span className="named"><b>{o.person.name}</b>{!usesApp(o.person) && <span className="tag">Doesn't use the app</span>}</span><WhoSaid stay={s} person={o.person} /></span>
              {(!o.left.length || o.person.id === me.id) && <span className="soft">{o.left.length ? `${partsFor(s, o.person.id).length - o.left.length} of ${partsFor(s, o.person.id).length} parts` : o.worries.length ? "Not happy yet" : "Works"}</span>}</div>
              {o.left.length > 0 && o.person.id !== me.id ? <Unfinished stay={s} standing={o}><a className="btn small" href={`${T}/look/${s.id}/${o.person.id}`}>Answer for {o.person.name}</a>{usesApp(o.person) && <Btn kind="small" onClick={() => remind(o)}>Remind</Btn>}</Unfinished>
                : o.worries.map((w) => <p key={w.part} className="note off"><b>{partTitle(w.part, o.person.id === me.id ? undefined : o.person.name)}: {ANSWERS[w.answer].toLowerCase()}</b>{w.note && <><br />"{w.note}"</>}</p>)}
            </li>))}</ul>
          <p className={`note ${happy ? "good" : ""}`}>{happy ? <><b>{forThem.length ? "It works for everyone." : "Everyone looked at all of it, and it works for everyone."}</b> {[...forThem, ""].join(" ")}{s.booked ? "Keep it." : "You can book it."}</> : <>{unfinished.length > 0 && <>Waiting for {names(unfinished)}. </>}{worried.length > 0 && <>{names(worried)} {worried.length === 1 ? "isn't" : "aren't"} happy with it yet.</>}</>}</p>
        </section>}
        {planner && <section className="stack tight">
          {!s.shown && <OnlyPlanners stay={s} />}
          <Btn onClick={() => go(`/t/${trip.id}/edit/${s.id}`)}>Change the details or add pictures</Btn>
          {!s.booked && <Btn onClick={() => (worried.length || doubts.length || s.cancelPolicy === "none" ? setSure(true) : book())}>I've booked it</Btn>}
        </section>}
      </div></div>
      {paying && <CostSheet paying={paying} onClose={() => setPaying(null)} />}
      {sure && <Sheet title="Mark it as booked?" unsaved={false} onClose={() => setSure(false)}>
        {worried.length > 0 && <p className="note off">{names(worried)} {worried.length === 1 ? "isn't" : "aren't"} happy with part of it.</p>}
        {doubts.map((d) => <p key={d} className="note off">{d}</p>)}
        {s.cancelPolicy === "none" && <p className="note off">It can't be refunded.</p>}
        <p>This tells everyone it's booked. You still book it on the listing's own site.</p>
        <Btn kind="main" onClick={book}>I've booked it</Btn>
      </Sheet>}
      {asking && planner && s.booked && !s.shown && <AskToShow stay={s} onClose={() => { setAsking(false); if (ask) leaveTo(`${T}/house/${s.id}`); }} />}
    </>
  );
}
