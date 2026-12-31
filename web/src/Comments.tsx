import { useEffect, useRef, useState } from "react";
import type { Comment, Talk, TripView } from "../../shared/types.ts";
import { dayText, weekdayText } from "../../shared/dates.ts";
import { nameOf, personOf, timeText, useTrip } from "./ctx.ts";
import { api } from "./api.ts";
import { Btn, Field, Remove } from "./ui.tsx";
import { useUnsaved } from "./unsaved.ts";
import { Face } from "./art.tsx";
import { isHotel } from "../../shared/hotel.ts";

/**
 * What people said about a place (stayId) or something on the plan (itemId). A trip kept on the phone from before there
 * were comments has no `talk`, so nothing shows.
 */
export function Comments({ talk, about, placeholder }: { talk: Talk | undefined; about: { stayId: string } | { itemId: string }; placeholder: string }) {
  const { trip, act } = useTrip();
  const [text, setText] = useState("");
  const seen = useSeen(talk, about);
  useUnsaved(!!text.trim());
  if (!talk) return null;
  if (!talk.comments) return talk.count ? <section><h2>Comments</h2><p className="note">{talk.count === 1 ? "1 comment. You'll see it" : `${talk.count} comments. You'll see them`} {"stayId" in about && trip.stays.some((s) => s.id === about.stayId && isHotel(s)) ? "once you've answered" : "once you've answered all of its parts"}.</p></section> : null;
  const send = async () => { const t = text; if (t.trim() && (await act("POST", "/comments", { ...about, text: t }))) setText((now) => (now === t ? "" : now)); };
  return (
    <section className="stack tight" ref={seen}>
      <h2>Comments</h2>
      {talk.comments.map((c) => <One key={c.id} comment={c} />)}
      <div className="addrow">
        <Field label="Your comment" maxLength={600} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void send(); }} />
        <Btn kind="dark" disabled={!text.trim()} onClick={send}>Send</Btn>
      </div>
      <p className="hint">Everyone on the trip can read this.</p>
    </section>
  );
}

function One({ comment: c }: { comment: Comment }) {
  const { trip, me, planner, today, act } = useTrip();
  const person = personOf(trip, c.personId);
  return (
    <div className="comment">
      {person && <Face person={person} size={32} />}
      <div className="grow">
        <p><b>{c.personId === me.id ? "You" : nameOf(trip, c.personId)}</b> <span className="soft">{whenText(c.at, today)}</span></p>
        <p className="pre">{c.text}</p>
        {(planner || c.personId === me.id) && <Remove label="Delete" sure="It's deleted for everyone." onRemove={() => act("DELETE", `/comments/${c.id}`)} />}
      </div>
    </div>
  );
}

/** The time today, the weekday for the rest of the last week, and the date before that. */
function whenText(at: string, today: string) {
  const d = new Date(at), two = (n: number) => String(n).padStart(2, "0");
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  if (day === today) return timeText(`${d.getHours()}:${two(d.getMinutes())}`);
  return (Date.parse(today) - Date.parse(day)) / 86_400_000 < 7 ? weekdayText(day) : dayText(day);
}

/** Says they've been read once they're on the screen. With no signal they stay new until the next look. */
function useSeen(talk: Talk | undefined, about: { stayId: string } | { itemId: string }) {
  const { trip, take } = useTrip();
  const ref = useRef<HTMLElement>(null);
  const upTo = talk?.unread.length ? talk.comments?.at(-1)?.id : undefined;
  useEffect(() => {
    const el = ref.current;
    if (!el || !upTo) return;
    const watch = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      watch.disconnect();
      api<TripView>("PUT", `/trips/${trip.id}/comments/seen`, { ...about, upTo }).then(take, () => {});
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [upTo, trip.id, take]);
  return ref;
}
