import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Front, TripCard } from "../../shared/types.ts";
import { api } from "./api.ts";
import { datesText, useTrip } from "./ctx.ts";
import { Icon } from "./ui.tsx";

// The last answer, so the arrow is there as soon as the next page is.
let seen: TripCard[] = [];

/** The trip's name with an arrow, and the list of your trips that opens under it, as Popcornheads does with groups (the owner's choice,
 * 29 December 2026). With only one trip there's nothing to press, so it's just the name. */
export function TripSwitch({ before = "" }: { before?: string }) {
  const { trip } = useTrip();
  const [trips, setTrips] = useState(seen);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Without it there's still the name, and More has the way to all your trips.
    void api<Front>("GET", "/trips").then((f) => setTrips((seen = f.trips)), () => {});
  }, [trip.id]);
  const place = () => {
    const r = button.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 6, left: r.left });
  };
  const shown = !!at;
  useEffect(() => {
    if (!shown) return;
    list.current!.querySelector("a")?.focus({ preventScroll: true });
    const outside = (e: Event) => { if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setAt(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setAt(null); button.current?.focus({ preventScroll: true }); } };
    const gone = () => setAt(null);
    addEventListener("pointerdown", outside, true);
    addEventListener("focusin", outside);
    addEventListener("keydown", key);
    addEventListener("hashchange", gone);
    // It goes along with its button.
    addEventListener("scroll", place);
    addEventListener("resize", place);
    return () => {
      removeEventListener("pointerdown", outside, true);
      removeEventListener("focusin", outside);
      removeEventListener("keydown", key);
      removeEventListener("hashchange", gone);
      removeEventListener("scroll", place);
      removeEventListener("resize", place);
    };
  }, [shown]);

  const others = trips.filter((t) => t.id !== trip.id);
  if (!others.length) return <>{before}{trip.title}</>;
  // The arrow stays on the last word's line.
  const cut = trip.title.lastIndexOf(" ") + 1;
  const row = (t: { title: string; startsOn: string | null; endsOn: string | null; off?: unknown }, here?: boolean): ReactNode => (
    <><span className="grow"><b>{t.title}</b><span className="soft">{datesText(t)}</span>{!here && !!t.off && <span className="soft">You're not coming</span>}</span>{here && <Icon name="check" />}</>
  );
  return (
    <>
      {before}
      <button type="button" ref={button} className="switcher" title="Switch trips" aria-expanded={shown} onClick={() => (shown ? setAt(null) : place())}>
        {trip.title.slice(0, cut)}
        <span>{trip.title.slice(cut)}<Icon name="down" size={20} /></span>
      </button>
      {at && createPortal(
        <div ref={list} className="triplist" style={{ top: at.top, maxHeight: `calc(100dvh - ${at.top + 8}px)`, "--from": `${at.left}px` } as CSSProperties}>
          <a href={`#/t/${trip.id}`} aria-current="true" onClick={() => setAt(null)}>{row(trip, true)}</a>
          {others.map((t) => <a key={t.id} href={`#/t/${t.id}`}>{row(t)}</a>)}
          <a className="all" href="#/">Your trips</a>
        </div>,
        document.body,
      )}
    </>
  );
}
