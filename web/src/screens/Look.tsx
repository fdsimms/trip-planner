import { useState } from "react";
import type { Answer, Part, PhotoKind, Stay } from "../../../shared/types.ts";
import { PARTS } from "../../../shared/types.ts";
import { partText, PART_TITLES } from "../../../shared/parts.ts";
import { ANSWERS } from "../../../shared/rules.ts";
import { fromAboveLink, streetViewLink } from "../../../shared/maps.ts";
import { mapOf, useTrip } from "../ctx.ts";
import { Btn, Field, Nothing } from "../ui.tsx";
import { AroundArt, Face, RoomArt, StairsArt } from "../art.tsx";
import { photoUrl } from "./Houses.tsx";

/**
 * A house, one part at a time. There's no "looks good" for the whole of it: each part is shown, then answered, because
 * it's easy to say yes to a listing without having seen the street.
 */
export function Look({ id }: { id: string }) {
  const { trip, me, act } = useTrip();
  const s = trip.stays.find((x) => x.id === id);
  const given = (p: Part) => s?.answers.find((a) => a.personId === me.id && a.part === p);
  const [step, setStep] = useState(() => Math.max(0, PARTS.findIndex((p) => { const a = given(p); return !a || a.stale; })));
  // Answers not sent yet. One is sent when they press Next, and thrown away if that part changes first.
  const [draft, setDraft] = useState<Partial<Record<Part, { answer: Answer; note: string; key: string }>>>({});
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  if (!s) return <Nothing title="That place isn't here anymore"><a className="btn" href={`#/t/${trip.id}/houses`}>See the places</a></Nothing>;
  const back = `#/t/${trip.id}/house/${s.id}`;
  const top = <header className="looktop"><div><b>{s.title}</b><a href={back}>Close</a></div><ol aria-label={`Part ${Math.min(step + 1, 5)} of 5`}>{PARTS.map((p, i) => <li key={p} className={i <= step ? "on" : ""} />)}</ol></header>;
  const part = PARTS[step];
  if (!part) return <>{top}<Done stay={s} onOpen={setStep} back={back} /></>;

  const room = s.rooms.find((r) => r.people.includes(me.id)) ?? null;
  const t = partText(part, s, room, me.wants, trip.people.length);
  const old = given(part);
  const d = draft[part]?.key === s.keys[part] ? draft[part] : old && !old.stale ? { answer: old.answer, note: old.note, key: s.keys[part] } : undefined;
  const set = (answer: Answer, note = d?.note ?? "") => setDraft({ ...draft, [part]: { answer, note, key: s.keys[part] } });
  const must = part === "around" ? s.photos.filter((p) => p.kind === "road" || p.kind === "above") : [];
  const unseen = must.filter((p) => !seen.has(p.id));
  const blocked = !d || unseen.length > 0;
  const next = async () => {
    const saved = old && !old.stale && old.answer === d!.answer && old.note === d!.note;
    if (saved || (await act("PUT", `/stays/${s.id}/answers`, { part, ...d! }))) { setStep(step + 1); scrollTo(0, 0); }
  };
  return (
    <>
      {top}
      <div className="look">
        <Pictures key={part} stay={s} part={part} roomId={room?.id} onSee={(p) => { if (!seen.has(p)) setSeen(new Set([...seen, p])); }} />
        <div className="lookside">
          <h1>{t.title}</h1>
          {t.flags.map((f) => <p key={f.title} className={`note ${f.kind}`}><b>{f.title}</b><br />{f.text}</p>)}
          <div>{t.lines.map((l) => <p key={l} className="pre">{l}</p>)}</div>
          {part === "around" && s.spot === "exact" && (s.lat != null || s.address) && <div className="row">{s.lat != null ? <><a className="btn small" href={streetViewLink(s.lat, s.lng!)} target="_blank" rel="noreferrer">Walk down the street</a><a className="btn small" href={fromAboveLink(s.lat, s.lng!)} target="_blank" rel="noreferrer">Fly over it</a></> : <a className="btn small" href={mapOf(s.address)} target="_blank" rel="noreferrer">See it on a map</a>}</div>}
          <div className="answer">
            {d && d.answer !== "works" && <Field label="What bothers you?" optional maxLength={400} value={d.note} onChange={(e) => set(d.answer, e.target.value)} placeholder={{ around: "e.g. too close to the road", room: "e.g. we need two bedside tables", stairs: "e.g. I'd rather sleep downstairs", nearby: "e.g. I want to walk to the water", cost: "e.g. more than I want to spend" }[part]} />}
            <div className="choice big">{(["works", "unsure", "no"] as const).map((a) => <button type="button" key={a} aria-pressed={d?.answer === a} onClick={() => set(a)}>{ANSWERS[a]}</button>)}</div>
            <div className="row"><Btn onClick={() => setStep(step - 1)} disabled={!step}>Back</Btn><Btn kind="main grow" disabled={blocked} onClick={next}>{unseen.length ? (unseen[0].kind === "above" ? "See it from above first" : "See it from the road first") : !d ? "Pick an answer first" : step === 4 ? "See my answers" : "Next"}</Btn></div>
          </div>
        </div>
      </div>
    </>
  );
}

const LABELS: Record<PhotoKind, string> = { road: "From the road", above: "From above", listing: "Listing photo", room: "The room", stairs: "The stairs", nearby: "Nearby" };
const SHOWN: Record<Part, PhotoKind[]> = { around: ["road", "above", "listing"], room: ["room"], stairs: ["stairs"], nearby: ["nearby"], cost: [] };
function Pictures({ stay, part, roomId, onSee }: { stay: Stay; part: Part; roomId?: string; onSee: (id: string) => void }) {
  const { trip } = useTrip();
  // The road and the view from above come before the listing's own photo, which is taken to leave the neighbors out.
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
    return <figure className="frame">{part === "around" ? <AroundArt around={stay.around} /> : part === "room" ? <RoomArt /> : <StairsArt steps={room?.steps == null ? stay.doorSteps : room.steps + (stay.doorSteps ?? 0)} />}<figcaption>A drawing, not the real place</figcaption></figure>;
  }
  const count = (k: PhotoKind) => pics.filter((p) => p.kind === k).length;
  return (
    <figure className="frame">
      <img key={now.id} src={photoUrl(trip.id, now.id)} alt={`${stay.title}: ${LABELS[now.kind].toLowerCase()}`} onLoad={() => onSee(now.id)} />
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
      {!worries && <span className="pop"><Face person={{ color: me.color, ready: true }} size={96} /></span>}
      <div><h1>{worries ? "Thanks for looking closely" : "You'd stay here"}</h1><p>{worries ? (planners.length ? `${planners.join(" and ")} will see what's bothering you${stay.booked && stay.cancelBy ? ", and there's time to change it" : ""}.` : "It's on the place's page.") : "You looked at all five parts, and they all work for you."}</p></div>
      <ul className="rows">{PARTS.map((p, i) => { const a = mine.find((x) => x.part === p); return <li key={p}><button type="button" className="line" onClick={() => onOpen(i)}><span className="grow">{PART_TITLES[p]}</span><b className={`tag ${a?.answer ?? ""}`}>{a ? (a.stale ? "Look again" : ANSWERS[a.answer]) : "Not looked at"}</b></button></li>; })}</ul>
      <p className="soft">Tap any of these to change it.</p>
      <a className="btn main" href={back}>Done</a>
    </div>
  );
}
