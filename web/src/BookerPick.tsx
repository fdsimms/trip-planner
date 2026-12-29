import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Item, Person } from "../../shared/types.ts";
import { useTrip } from "./ctx.ts";
import { Icon } from "./ui.tsx";
import { Face } from "./art.tsx";

/** Who's going to book something, as a button with their name that lists the planners. Taking a name off is picking "Nobody yet" (the
 * owner's choice, 29 December 2026, over "I'll book it" and "I can't" buttons, initials alone, and a list grouped by person). */
export function BookerPick({ item }: { item: Item }) {
  const { trip, act } = useTrip();
  const [at, setAt] = useState<{ top?: number; bottom?: number; right: number; room: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  const planners = trip.people.filter((p) => p.planner).sort((a, b) => Number(b.id === trip.me) - Number(a.id === trip.me));
  const booker = trip.people.find((p) => p.id === item.booker);
  const nameFor = (p: Person) => (p.id === trip.me ? "Me" : p.name);
  // Under the button, or over it when there isn't room below.
  const place = () => {
    const r = button.current!.getBoundingClientRect();
    const right = Math.max(8, document.documentElement.clientWidth - r.right);
    const below = innerHeight - r.bottom - 14, above = r.top - 14;
    const down = below >= (planners.length + 1) * 56 || below >= above;
    setAt(down ? { top: r.bottom + 6, right, room: below } : { bottom: innerHeight - r.top + 6, right, room: above });
  };
  const shown = !!at;
  const shut = () => { setAt(null); button.current?.focus({ preventScroll: true }); };
  useEffect(() => {
    if (!shown) return;
    (list.current!.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? list.current!.querySelector("button"))?.focus({ preventScroll: true });
    const outside = (e: Event) => { if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setAt(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") shut(); };
    const gone = () => setAt(null);
    addEventListener("pointerdown", outside, true);
    addEventListener("focusin", outside);
    addEventListener("keydown", key);
    addEventListener("hashchange", gone);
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

  const pick = async (person: string | null) => {
    shut();
    if (person === item.booker) return;
    setBusy(true);
    await act("PUT", `/items/${item.id}/booker`, { person });
    setBusy(false);
  };
  const row = (id: string | null, name: string, face?: Person) => (
    <button type="button" key={id ?? ""} aria-pressed={item.booker === id} onClick={() => void pick(id)}>{face && <Face person={face} size={26} />}<span className="grow">{name}</span>{item.booker === id && <Icon name="check" size={20} />}</button>
  );
  return (
    <>
      <button type="button" ref={button} className={`picker${booker ? "" : " none"}`} disabled={busy} aria-busy={busy} aria-expanded={shown}
        aria-label={`Who's booking ${item.title}: ${booker ? nameFor(booker) : "nobody yet"}`} onClick={() => (shown ? setAt(null) : place())}>
        {booker && <Face person={booker} size={26} />}<span>{booker ? nameFor(booker) : "Who?"}</span><Icon name="down" size={18} />
      </button>
      {at && createPortal(
        <div ref={list} className="picklist" role="group" aria-label="Who's booking it?" style={{ top: at.top, bottom: at.bottom, maxHeight: at.room, "--from": `${at.right}px` } as CSSProperties}>
          {planners.map((p) => row(p.id, nameFor(p), p))}
          {row(null, "Nobody yet")}
        </div>,
        document.body,
      )}
    </>
  );
}
