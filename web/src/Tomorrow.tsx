import { useRef, useState } from "react";
import type { PackItem } from "../../shared/types.ts";
import { needsBooking, yourDay } from "../../shared/rules.ts";
import { type Ahead, aheadCard, type AheadCard, bookFor, groupMessage, leftToday, notKnown, toPack } from "../../shared/tomorrow.ts";
import { BookList } from "./Booking.tsx";
import { Credit } from "./Credit.tsx";
import { AskHome } from "./LeavingFrom.tsx";
import { directions, useTrip } from "./ctx.ts";
import { MessageSheet } from "./Remind.tsx";
import { BookedIt, type NewRide, OpenRide, RideForm } from "./RideSheet.tsx";
import { DayPlan } from "./screens/Days.tsx";
import { Tonight } from "./screens/Houses.tsx";
import { PackCheck } from "./screens/Packing.tsx";
import { Btn, Icon } from "./ui.tsx";

/** On Home before a day that matters, above everything else (the owner's choice, 31 December 2026, over a card that opens a page of its own, and over every
 *  evening of the trip). What's in it, and when, is `shared/tomorrow.ts`. */
export function GetReady({ ahead, during }: { ahead: Ahead; /** The trip has started, so there's today and tonight too. */ during: boolean }) {
  const { trip, me, planner, there } = useTrip();
  const [sending, setSending] = useState(false);
  const card = aheadCard(trip, me, ahead), left = leftToday(yourDay(trip.items.filter((i) => i.day === there.day), me, trip.people).mine, there);
  return (
    <>
      {card && <First card={card} />}
      <AskHome ahead={ahead} />
      <DayPlan key={ahead.day} day={ahead.day} title="Tomorrow" moves ready />
      {ahead.why === "start" && <StillToPack />}
      <BookList tomorrow list={bookFor(trip, me, ahead, card)} />
      <NotKnown ahead={ahead} />
      {planner && trip.people.length > 1 && <div><Btn onClick={() => setSending(true)}>Send everyone tomorrow's plan</Btn></div>}
      {during && <Tonight />}
      {during && left && <DayPlan day={there.day} title="Today" moves now={there.time} />}
      {sending && <MessageSheet title="Send tomorrow's plan" text={groupMessage(trip, ahead)} hint="Change anything you like. You choose how to send it, such as a text. Door codes and confirmation numbers are left out." onClose={() => setSending(false)} />}
    </>
  );
}

function First({ card: c }: { card: AheadCard }) {
  const { trip } = useTrip();
  const [plan, setPlan] = useState<NewRide | null>(null);
  const note = c.leaving?.leaveNote, buttons = !!c.ride || !!c.go || !!c.to;
  return (
    <section className="call"><h2>{c.title}</h2>
      {(c.lines.length > 0 || note) && <div>{c.lines.map((l) => <p key={l}>{l}</p>)}{note && <><p><b>Before you leave</b></p><p className="pre">{note}</p></>}</div>}
      {buttons && <div className="row">
        {c.ride && <OpenRide ride={c.ride} />}
        {c.ride && needsBooking(c.ride) && <BookedIt ride={c.ride} kind="lined" />}
        {c.go && <a className="btn dark" href={directions(c.go.place)} target="_blank" rel="noreferrer">{c.go.label}</a>}
        {c.to && <Btn kind="lined" onClick={() => setPlan({ to: c.to })}>Plan a ride there</Btn>}
      </div>}
      {c.driving && <Credit />}
      {plan && trip.startsOn && <RideForm start={plan} onClose={() => setPlan(null)} />}
    </section>
  );
}

/** The same lists as in Lists. What's checked off here stays until they leave the page, so it can be taken back. */
function StillToPack() {
  const { trip, me } = useTrip();
  const seen = useRef(new Set<string>()).current;
  for (const p of toPack(trip, me.id)) seen.add(p.id);
  const list = trip.packing.filter((p) => seen.has(p.id) && (p.mine || p.everyone || p.broughtBy === me.id));
  if (!list.length) return null;
  const row = (p: PackItem) => <li key={p.id} className="line"><PackCheck item={p} /><span className="grow"><b className={p.packed ? "done" : ""}>{p.title}</b>{!p.mine && !p.everyone && <span className="soft">You're bringing it for everyone</span>}</span></li>;
  return <section className="stack tight"><h2>Still to pack</h2><ul className="rows">{list.map(row)}</ul><p><a href={`#/t/${trip.id}/packing/mine`}>See all your lists</a></p></section>;
}

/** What nobody has said about tomorrow. Whoever can't add it still sees that it's missing. */
function NotKnown({ ahead }: { ahead: Ahead }) {
  const { trip, me, planner } = useTrip();
  const list = notKnown(trip, me, ahead);
  if (!list.length) return null;
  return (
    <section><h2>Not known yet</h2><ul className="rows">{list.map((u) => (
      <li key={u.title}>{planner || u.own ? <a className="line" href={`#/t/${trip.id}/${u.href}`}><span className="grow"><b>{u.title}</b><span className="soft">{u.own ? "Say how" : "Add it"}</span></span><Icon name="next" /></a> : <div className="line"><span className="grow"><b>{u.title}</b></span></div>}</li>
    ))}</ul></section>
  );
}
