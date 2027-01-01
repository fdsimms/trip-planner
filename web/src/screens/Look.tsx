import { wantsAt } from "../../../shared/wants.ts";
import { needsRate } from "../../../shared/spend.ts";
import { useRates } from "../rates.ts";
import { useRef, useState } from "react";
import { lastRefundDay } from "../../../shared/refunds.ts";
import type { Answer, Part, Person, PhotoKind, Room, Stay } from "../../../shared/types.ts";
import { PARTS } from "../../../shared/types.ts";
import { partTitle } from "../../../shared/parts.ts";
import { partFacts, petTitle, type Looker } from "../../../shared/facts.ts";
import { isHotel } from "../../../shared/hotel.ts";
import { petsWith, theirPets } from "../../../shared/pets.ts";
import { SittingPets } from "../petArt.tsx";
import { isAsked } from "../../../shared/asked.ts";
import { SaidForYou } from "../Answers.tsx";
import { ANSWERS, share, sleepers, staysHere } from "../../../shared/rules.ts";
import { fromAboveLink, streetViewLink } from "../../../shared/maps.ts";
import { mapOf, useTrip } from "../ctx.ts";
import { Btn, Field, Nothing } from "../ui.tsx";
import { same } from "../../../shared/edits.ts";
import { useLeaving } from "../unsaved.ts";
import { AroundArt, Face, RoomArt, StairsArt } from "../art.tsx";
import { Asked, Notes, Rows } from "../Facts.tsx";
import { Pictures, picturesOf } from "../Pictures.tsx";
import { HotelLook } from "./HotelLook.tsx";

interface Said { answer: Answer; note: string; key: string }
/** What was sent, or is on its way, so nothing goes twice and a change of mind arrives after what it changes. */
type Sent = { said: Said & { part: Part }; done: Promise<boolean> };

/** A hotel is one page with one answer (HotelLook.tsx), and everything else is looked at one part at a time. */
export function Look({ id, person }: { id: string; person?: string }) {
  const { trip } = useTrip();
  const s = trip.stays.find((x) => x.id === id);
  // A copy of the trip kept from before hotels had a page of their own has no name for it to answer with.
  return s && isHotel(s) && s.whole ? <HotelLook stay={s} person={person} /> : <InParts id={id} person={person} />;
}

/**
 * A place to stay, one part at a time. There's no "looks good" for the whole of it: each part is shown, then answered.
 * With `person`, a planner goes through it with somebody, and sees what that person would be shown.
 */
function InParts({ id, person }: { id: string; person?: string }) {
  const { trip, me, planner, today, act } = useTrip();
  const s = trip.stays.find((x) => x.id === id);
  const who = person ? trip.people.find((p) => p.id === person) : me;
  const { rates } = useRates(!!s && needsRate(wantsAt(who?.wants ?? null, s, trip.stops)?.spend, s.currency));
  const other = !!who && who.id !== me.id;
  const keys: Partial<Record<Part, string>> = (other ? s?.keysFor?.[who.id] : s?.keys) ?? {};
  // Someone else's own answers stay theirs, so only the parts they haven't answered are gone through.
  const [parts] = useState(() => PARTS.filter((p) => keys[p]));
  const given = (p: Part) => s?.answers.find((a) => a.personId === who?.id && a.part === p && (other || !a.by));
  const forMe = (p: Part) => (other ? undefined : s?.answers.find((a) => a.personId === me.id && a.part === p && a.by && !a.stale));
  const [step, setStep] = useState(() => Math.max(0, parts.findIndex((p) => { const a = given(p); return !a || a.stale; })));
  // What they picked here. "Works for me" is sent at once. The others are sent when they go on, or leave, so the planner
  // gets the reason along with them. Any of them is thrown away if that part changes first.
  const [draft, setDraft] = useState<Partial<Record<Part, Said>>>({});
  const last = useRef<Sent | null>(null);
  const send = (part: Part, d: Said): Promise<boolean> => {
    const said = { ...d, part, ...(other ? { person: who.id } : {}) };
    if (last.current && same(last.current.said, said)) return last.current.done;
    const mine: Sent = { said, done: (last.current?.done ?? Promise.resolve(true)).then(() => act("PUT", `/stays/${id}/answers`, said)).then((ok) => { if (!ok && last.current === mine) last.current = null; return ok; }) };
    last.current = mine;
    return mine.done;
  };
  /** Theirs for a part, when it isn't what's saved. */
  const unsaid = (p: Part) => {
    const d = draft[p], a = given(p);
    return d && d.key === keys[p] && !(a && !a.stale && a.answer === d.answer && a.note === (d.answer === "works" ? "" : d.note.trim())) ? d : null;
  };
  useLeaving(() => { for (const p of PARTS) { const d = unsaid(p); if (d) void send(p, d); } });
  if (!s) return <Nothing title="That place isn't here anymore"><a className="btn" href={`#/t/${trip.id}/houses`}>See the places</a></Nothing>;
  const back = `#/t/${trip.id}/house/${s.id}`;
  const top = <header className="looktop"><div><b>{s.title}</b><a href={back} data-back>Close</a></div><ol aria-label={`Part ${Math.min(step + 1, parts.length)} of ${parts.length}`}>{parts.map((p, i) => <li key={p} className={i <= step ? "on" : ""} />)}</ol></header>;
  if (!who || !isAsked(who) || (other && !planner)) return <>{top}<Nothing title="There's nothing to answer here" /></>;
  if (!staysHere(s, who)) return <>{top}<Nothing title={other ? `${who.name} isn't staying here` : "You aren't staying here"}><p>There's nothing to answer.</p></Nothing></>;
  if (!parts.length) return <>{top}<Nothing title={s.shown ? `${who.name} has answered everything here` : "Only planners see this place"}>{!s.shown && <p>Show it to everyone first.</p>}</Nothing></>;
  const part = parts[step];
  if (!part) return <>{top}<Done stay={s} who={who} parts={parts} onOpen={setStep} back={back} /></>;

  const label = (a: Answer) => (other && a === "works" ? "Works" : ANSWERS[a]);
  const room = s.rooms.find((r) => r.people.includes(who.id)) ?? null;
  const name = other ? who.name : undefined;
  const looker: Looker = { room, wants: wantsAt(who.wants, s, trip.stops), mine: share(s, trip.people, who.id), pets: theirPets(trip.pets, sleepers(s, trip.people), who.id, name), today, rates, name };
  const t = partFacts(part, s, looker), pics = picturesOf(s, SHOWN[part], room?.id);
  // With no picture of what's nearby, it's drawn as bars, which say the same as the rows would.
  const bars = part === "nearby" && !pics.length && s.nearby.length > 0;
  const old = given(part), forYou = forMe(part), key = keys[part] ?? "";
  const d = draft[part]?.key === key ? draft[part] : old && !old.stale ? { answer: old.answer, note: old.note, key } : undefined;
  const set = (answer: Answer, note = d?.note ?? "") => {
    const now = { answer, note, key };
    setDraft({ ...draft, [part]: now });
    if (answer === "works") void send(part, now);
  };
  const waiting = unsaid(part);
  const next = async () => { if (!waiting || (await send(part, waiting))) { setStep(step + 1); scrollTo(0, 0); } };
  const before = () => { if (waiting) void send(part, waiting); setStep(step - 1); };
  return (
    <>
      {top}
      <div className="look">
        <Pictures key={part} stay={s} pics={pics}>{bars ? <Bars stay={s} /> : <Drawing stay={s} part={part} person={who.id} room={room} />}</Pictures>
        <div className="lookside">
          {other && <p className="note"><b>You're answering for {who.name}.</b> Show {who.name} the pictures, or read this out.</p>}
          <h1>{part === "pets" && looker.pets ? petTitle(looker.pets) : partTitle(part, s.kind, name)}</h1>
          <Asked rows={t.asked} name={name} />
          {!bars && <Rows rows={t.rows} />}
          <Notes notes={t.notes} />
          {part === "around" && s.spot === "exact" && (s.lat != null || s.address) && <div className="row">{s.lat != null ? <><a className="btn small" href={streetViewLink(s.lat, s.lng!)} target="_blank" rel="noreferrer">Walk down the street</a><a className="btn small" href={fromAboveLink(s.lat, s.lng!)} target="_blank" rel="noreferrer">Fly over it</a></> : <a className="btn small" href={mapOf(s.address)} target="_blank" rel="noreferrer">See it on a map</a>}</div>}
          <div className="answer">
            {forYou && !d && <SaidForYou by={forYou.by!} answer={ANSWERS[forYou.answer]} />}
            {d && d.answer !== "works" && <Field label={other ? `What bothers ${who.name}?` : "What bothers you?"} optional maxLength={400} value={d.note} onChange={(e) => set(d.answer, e.target.value)} placeholder={{ around: "e.g. too close to the road", room: "e.g. we need two bedside tables", stairs: "e.g. I'd rather sleep downstairs", nearby: "e.g. I want to walk to the water", pets: "e.g. there's no yard", cost: "e.g. more than I want to spend" }[part]} />}
            <div className="choice big">{(["works", "unsure", "no"] as const).map((a) => <button type="button" key={a} aria-pressed={d?.answer === a} onClick={() => set(a)}>{label(a)}</button>)}</div>
            <div className="row"><Btn onClick={before} disabled={!step}>Back</Btn><Btn kind="main grow" disabled={!d} onClick={next}>{!d ? "Pick an answer first" : step === parts.length - 1 ? (other ? "See the answers" : "See my answers") : "Next"}</Btn></div>
          </div>
        </div>
      </div>
    </>
  );
}

const SHOWN: Record<Part, PhotoKind[]> = { around: ["road", "above", "listing"], room: ["room"], stairs: ["stairs"], nearby: ["nearby"], pets: [], cost: [] };
function Bars({ stay }: { stay: Stay }) {
  const most = Math.max(...stay.nearby.map((n) => n.minutes), 1);
  return <div className="frame bars">{stay.nearby.map((n) => <div key={n.what}><p><span>{n.what}</span><b>{n.minutes} min {n.how}</b></p><i style={{ width: `${Math.max(4, (n.minutes / most) * 100)}%` }} /></div>)}</div>;
}
/** Where there's no picture. No caption saying it's a drawing (the owner's choice, 31 December 2026, over "A drawing, not the real place"). */
function Drawing({ stay, part, person, room }: { stay: Stay; part: Part; person: string; room: Room | null }) {
  const { trip } = useTrip();
  if (part === "cost" || part === "nearby") return null;
  return <figure className="frame">{part === "around" ? <AroundArt around={stay.around} scene={trip.scene} /> : part === "pets" ? <AroundArt around={stay.around} scene={trip.scene}><SittingPets pets={petsWith(trip.pets, [{ id: person }])} /></AroundArt> : part === "room" ? <RoomArt /> : <StairsArt steps={room?.steps == null ? stay.doorSteps : room.steps + (stay.doorSteps ?? 0)} />}</figure>;
}

function Done({ stay, who, parts, onOpen, back }: { stay: Stay; who: Person; parts: Part[]; onOpen: (step: number) => void; back: string }) {
  const { me, trip } = useTrip();
  const other = who.id !== me.id;
  const mine = stay.answers.filter((a) => a.personId === who.id && parts.includes(a.part) && (other || !a.by));
  const worries = mine.filter((a) => a.answer !== "works").length;
  const planners = trip.people.filter((p) => p.planner && p.id !== me.id).map((p) => p.name);
  return (
    <div className="stack narrow done-page">
      {!worries && <span className="pop"><Face person={who} size={96} /></span>}
      {other ? <div><h1>{worries ? "Those are the answers" : `It works for ${who.name}`}</h1><p>{worries ? `What's bothering ${who.name} is on the place's page, for planners to see.` : `You answered for ${who.name}, and everyone who's planning can see that.`}</p></div> : <div><h1>{worries ? "Thanks for looking closely" : "You'd stay here"}</h1><p>{worries ? (planners.length ? `${planners.join(" and ")} will see what's bothering you${stay.booked && lastRefundDay(stay) ? ", and there's time to change it" : ""}.` : "It's on the place's page.") : "You looked at every part, and they all work for you."}</p></div>}
      <ul className="rows">{parts.map((p, i) => { const a = mine.find((x) => x.part === p); return <li key={p}><button type="button" className="line" onClick={() => onOpen(i)}><span className="grow">{partTitle(p, stay.kind, other ? who.name : undefined)}</span><b className={`tag ${a?.answer ?? ""}`}>{a ? (a.stale ? "Look again" : other && a.answer === "works" ? "Works" : ANSWERS[a.answer]) : "Not looked at"}</b></button></li>; })}</ul>
      <p className="soft">Tap any of these to change it.</p>
      <a className="btn main" href={back} data-back>Done</a>
    </div>
  );
}
