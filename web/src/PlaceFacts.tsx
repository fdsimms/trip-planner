import type { ReactNode } from "react";
import { bothersOf, hotelAnswer, isHotel, noNeed, whyNow, worksForYou } from "../../shared/hotel.ts";
import { arrivalRows, placeRows } from "../../shared/facts.ts";
import { partTitle } from "../../shared/parts.ts";
import { theirOwn } from "../../shared/asked.ts";
import { dayText } from "../../shared/dates.ts";
import type { PlannedLine } from "../../shared/costs.ts";
import { ANSWERS, ownStanding, partsFor, share, sleepers, stillAsked, staysHere } from "../../shared/rules.ts";
import type { Stay } from "../../shared/types.ts";
import { directions, nameOf, useTrip } from "./ctx.ts";
import { CallLink } from "./Calling.tsx";
import { Notes, Rows } from "./Facts.tsx";
import { TicketRows } from "./Tickets.tsx";
import { Icon } from "./ui.tsx";

// What's on a place's own page (screens/Houses.tsx), as labels and values.

/** `unpaid` is what's left to pay of it, once some of it has been. */
export function AtTheTop({ stay: s, paid, unpaid }: { stay: Stay; paid: boolean; unpaid?: PlannedLine }) {
  const { trip, me, today } = useTrip();
  const inIt = staysHere(s, me);
  return <Rows rows={placeRows(s, { who: s.who.length || !inIt ? sleepers(s, trip.people).map((p) => p.id) : null, mine: inIt ? share(s, trip.people, me.id) : null, paid: paid ? (unpaid ? unpaid.paid : "all") : null, today })} />;
}

/** Everything needed to get in the door. `times` is for its page, where when to be there and when to be out go with it. */
export function Arriving({ stay: s, times = false, children }: { stay: Stay; times?: boolean; /** More to do there, beside the directions. */ children?: ReactNode }) {
  const place = s.address || (s.lat != null ? `${s.lat},${s.lng}` : "");
  return (
    <div className="stack tight">
      <Rows rows={arrivalRows(s, times)} />
      <Notes notes={s.arriveNote ? [s.arriveNote] : []} />
      {times && s.leaveNote && <p className="pre"><b>Before you leave</b><br />{s.leaveNote}</p>}
      <TicketRows on={{ stayId: s.id }} />
      {(place || s.phone) && <div className="row">{place && <a className="btn dark" href={directions(place)} target="_blank" rel="noreferrer">Directions</a>}{s.phone && <CallLink phone={s.phone} name={s.title} kind="lined" />}{children}</div>}
    </div>
  );
}

/** For whoever hasn't said if it works for them. Once nobody has to anymore it's a plain row, and not a yellow card (`stillAsked`). */
export function SayIfItWorks({ stay: s }: { stay: Stay }) {
  const { trip, me, today } = useTrip();
  const { left } = ownStanding(s, me), look = `#/t/${trip.id}/look/${s.id}`, hotel = isHotel(s), parts = partsFor(s, me.id).length;
  const forMe = s.answers.find((a) => a.personId === me.id && a.by && !a.stale);
  if (!stillAsked(s, { startsOn: trip.startsOn, today })) return <ul className="rows"><li><a className="line" href={look}><span className="grow"><b>{hotel ? "Say if it works for you" : "Look at it one part at a time"}</b><span className="soft">{noNeed(!!trip.startsOn && trip.startsOn <= today)}</span></span><Icon name="next" /></a></li></ul>;
  const again = s.answers.some((a) => a.personId === me.id && a.stale && !a.by);
  return (
    <div className="call">
      <h2>{hotel ? worksForYou(s) : left.length === parts ? "Look at it one part at a time" : `${left.length} ${left.length === 1 ? "part" : "parts"} left to look at`}</h2>
      {hotel && <p>{whyNow(s, again, today)}</p>}
      {s.answerBy ? <p>Please answer by {dayText(s.answerBy)}.</p> : !hotel && <p>It takes a few minutes.</p>}
      {forMe && <p>{nameOf(trip, forMe.by!)} answered for you. {hotel ? "Your own answer counts instead, once you've given it." : "Your own answers count instead, once you've looked."}</p>}
      <a className="btn dark" href={look}>{hotel ? "Take a look" : "Look around"}</a>
    </div>
  );
}

/** Theirs, once they've said. */
export function WhatYouSaid({ stay: s }: { stay: Stay }) {
  const { trip, me } = useTrip();
  const mine = theirOwn(s.answers).filter((a) => a.personId === me.id), parts = partsFor(s, me.id), one = isHotel(s) ? hotelAnswer(parts, mine) : null;
  // A hotel's one answer is about all of it, unless they said what bothers them.
  const bothers = bothersOf(parts).filter((b) => one?.bothers.includes(b.key));
  const rows = one ? (bothers.length ? bothers.map((b) => ({ key: b.key as string, what: b.label, answer: one.answer })) : [{ key: "all", what: "The hotel", answer: one.answer }]) : mine.map((a) => ({ key: a.part as string, what: partTitle(a.part, s.kind), answer: a.answer }));
  return (
    <section><h2>What you said</h2>
      <ul className="rows">{rows.map((r) => <li key={r.key} className="line"><span className="grow">{r.what}</span><b className={`tag ${r.answer}`}>{ANSWERS[r.answer]}</b></li>)}{one?.note && <li className="line"><span className="grow soft">“{one.note}”</span></li>}</ul>
      <a className="btn" href={`#/t/${trip.id}/look/${s.id}`}>{one ? "Look again, or change your answer" : "Look again, or change an answer"}</a>
    </section>
  );
}
