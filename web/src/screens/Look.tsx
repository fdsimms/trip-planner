import { useRef, useState } from "react";
import { lastRefundDay } from "../../../shared/refunds.ts";
import type { Answer, Part, PhotoKind, Stay } from "../../../shared/types.ts";
import { PARTS } from "../../../shared/types.ts";
import { partText, PART_TITLES } from "../../../shared/parts.ts";
import { ANSWERS, share, staysHere } from "../../../shared/rules.ts";
import { fromAboveLink, streetViewLink } from "../../../shared/maps.ts";
import { mapOf, useTrip } from "../ctx.ts";
import { Btn, Field, Nothing } from "../ui.tsx";
import { same } from "../../../shared/edits.ts";
import { useLeaving } from "../unsaved.ts";
import { AroundArt, Face, RoomArt, StairsArt } from "../art.tsx";
import { photoUrl } from "./Houses.tsx";

interface Said { answer: Answer; note: string; key: string }
/** What was sent, or is on its way, so nothing goes twice and a change of mind arrives after what it changes. */
type Sent = { said: Said & { part: Part }; done: Promise<boolean> };

/**
 * A place to stay, one part at a time. There's no "looks good" for the whole of it: each part is shown, then answered.
 */
export function Look({ id }: { id: string }) {
  const { trip, me, act } = useTrip();
  const s = trip.stays.find((x) => x.id === id);
  const given = (p: Part) => s?.answers.find((a) => a.personId === me.id && a.part === p);
  const [step, setStep] = useState(() => Math.max(0, PARTS.findIndex((p) => { const a = given(p); return !a || a.stale; })));
  // What they picked here. "Works for me" is sent at once. The others are sent when they go on, or leave, so the planner
  // gets the reason along with them. Any of them is thrown away if that part changes first.
  const [draft, setDraft] = useState<Partial<Record<Part, Said>>>({});
  const last = useRef<Sent | null>(null);
  const send = (part: Part, d: Said): Promise<boolean> => {
    const said = { ...d, part };
    if (last.current && same(last.current.said, said)) return last.current.done;
    const mine: Sent = { said, done: (last.current?.done ?? Promise.resolve(true)).then(() => act("PUT", `/stays/${id}/answers`, said)).then((ok) => { if (!ok && last.current === mine) last.current = null; return ok; }) };
    last.current = mine;
    return mine.done;
  };
  /** Theirs for a part, when it isn't what's saved. */
  const unsaid = (p: Part) => {
    const d = draft[p], a = given(p);
    return d && d.key === s?.keys[p] && !(a && !a.stale && a.answer === d.answer && a.note === (d.answer === "works" ? "" : d.note.trim())) ? d : null;
  };
  useLeaving(() => { for (const p of PARTS) { const d = unsaid(p); if (d) void send(p, d); } });
  if (!s) return <Nothing title="That place isn't here anymore"><a className="btn" href={`#/t/${trip.id}/houses`}>See the places</a></Nothing>;
  const back = `#/t/${trip.id}/house/${s.id}`;
  const top = <header className="looktop"><div><b>{s.title}</b><a href={back}>Close</a></div><ol aria-label={`Part ${Math.min(step + 1, 5)} of 5`}>{PARTS.map((p, i) => <li key={p} className={i <= step ? "on" : ""} />)}</ol></header>;
  const part = PARTS[step];
  if (!staysHere(s, me)) return <>{top}<Nothing title="You aren't staying here"><p>There's nothing to answer.</p></Nothing></>;
  if (!part) return <>{top}<Done stay={s} onOpen={setStep} back={back} /></>;

  const room = s.rooms.find((r) => r.people.includes(me.id)) ?? null;
  const t = partText(part, s, room, me.wants, share(s, trip.people, me.id));
  const old = given(part);
  const d = draft[part]?.key === s.keys[part] ? draft[part] : old && !old.stale ? { answer: old.answer, note: old.note, key: s.keys[part] } : undefined;
  const set = (answer: Answer, note = d?.note ?? "") => {
    const now = { answer, note, key: s.keys[part] };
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
        <Pictures key={part} stay={s} part={part} roomId={room?.id} />
        <div className="lookside">
          <h1>{t.title}</h1>
          {t.flags.map((f) => <p key={f.title} className={`note ${f.kind}`}><b>{f.title}</b><br />{f.text}</p>)}
          <div>{t.lines.map((l) => <p key={l} className="pre">{l}</p>)}</div>
          {part === "around" && s.spot === "exact" && (s.lat != null || s.address) && <div className="row">{s.lat != null ? <><a className="btn small" href={streetViewLink(s.lat, s.lng!)} target="_blank" rel="noreferrer">Walk down the street</a><a className="btn small" href={fromAboveLink(s.lat, s.lng!)} target="_blank" rel="noreferrer">Fly over it</a></> : <a className="btn small" href={mapOf(s.address)} target="_blank" rel="noreferrer">See it on a map</a>}</div>}
          <div className="answer">
            {d && d.answer !== "works" && <Field label="What bothers you?" optional maxLength={400} value={d.note} onChange={(e) => set(d.answer, e.target.value)} placeholder={{ around: "e.g. too close to the road", room: "e.g. we need two bedside tables", stairs: "e.g. I'd rather sleep downstairs", nearby: "e.g. I want to walk to the water", cost: "e.g. more than I want to spend" }[part]} />}
            <div className="choice big">{(["works", "unsure", "no"] as const).map((a) => <button type="button" key={a} aria-pressed={d?.answer === a} onClick={() => set(a)}>{ANSWERS[a]}</button>)}</div>
            <div className="row"><Btn onClick={before} disabled={!step}>Back</Btn><Btn kind="main grow" disabled={!d} onClick={next}>{!d ? "Pick an answer first" : step === 4 ? "See my answers" : "Next"}</Btn></div>
          </div>
        </div>
      </div>
    </>
  );
}

const LABELS: Record<PhotoKind, string> = { road: "From the road", above: "From above", listing: "Listing photo", room: "The room", stairs: "The stairs", nearby: "Nearby" };
const SHOWN: Record<Part, PhotoKind[]> = { around: ["road", "above", "listing"], room: ["room"], stairs: ["stairs"], nearby: ["nearby"], cost: [] };
function Pictures({ stay, part, roomId }: { stay: Stay; part: Part; roomId?: string }) {
  const { trip } = useTrip();
  const pics = SHOWN[part].flatMap((k) => stay.photos.filter((p) => p.kind === k && (k !== "room" || p.roomId === roomId)));
  const [at, setAt] = useState(0);
  const now = pics[Math.min(at, pics.length - 1)];
  if (!now) {
    if (part === "nearby" && stay.nearby.length) {
      const most = Math.max(...stay.nearby.map((n) => n.minutes), 1);
      return <div className="frame bars">{stay.nearby.map((n) => <div key={n.what}><p><span>{n.what}</span><b>{n.minutes} min {n.how}</b></p><i style={{ width: `${Math.max(4, (n.minutes / most) * 100)}%` }} /></div>)}</div>;
    }
    if (part === "cost" || part === "nearby") return null;
    const room = stay.rooms.find((r) => r.id === roomId);
    return <figure className="frame">{part === "around" ? <AroundArt around={stay.around} scene={trip.scene} /> : part === "room" ? <RoomArt /> : <StairsArt steps={room?.steps == null ? stay.doorSteps : room.steps + (stay.doorSteps ?? 0)} />}<figcaption>A drawing, not the real place</figcaption></figure>;
  }
  const count = (k: PhotoKind) => pics.filter((p) => p.kind === k).length;
  return (
    <figure className="frame">
      <img key={now.id} src={photoUrl(trip.id, now.id)} alt={`${stay.title}: ${LABELS[now.kind].toLowerCase()}`} />
      {pics.length > 1 && <div className="choice views">{pics.map((p, i) => <button type="button" key={p.id} aria-pressed={p === now} onClick={() => setAt(i)}>{LABELS[p.kind]}{count(p.kind) > 1 ? ` ${pics.slice(0, i + 1).filter((x) => x.kind === p.kind).length}` : ""}</button>)}</div>}
    </figure>
  );
}

function Done({ stay, onOpen, back }: { stay: Stay; onOpen: (step: number) => void; back: string }) {
  const { me, trip } = useTrip();
  const mine = stay.answers.filter((a) => a.personId === me.id);
  const worries = mine.filter((a) => a.answer !== "works").length;
  const planners = trip.people.filter((p) => p.planner && p.id !== me.id).map((p) => p.name);
  return (
    <div className="stack narrow done-page">
      {!worries && <span className="pop"><Face person={me} size={96} /></span>}
      <div><h1>{worries ? "Thanks for looking closely" : "You'd stay here"}</h1><p>{worries ? (planners.length ? `${planners.join(" and ")} will see what's bothering you${stay.booked && lastRefundDay(stay) ? ", and there's time to change it" : ""}.` : "It's on the place's page.") : "You looked at all five parts, and they all work for you."}</p></div>
      <ul className="rows">{PARTS.map((p, i) => { const a = mine.find((x) => x.part === p); return <li key={p}><button type="button" className="line" onClick={() => onOpen(i)}><span className="grow">{PART_TITLES[p]}</span><b className={`tag ${a?.answer ?? ""}`}>{a ? (a.stale ? "Look again" : ANSWERS[a.answer]) : "Not looked at"}</b></button></li>; })}</ul>
      <p className="soft">Tap any of these to change it.</p>
      <a className="btn main" href={back}>Done</a>
    </div>
  );
}
