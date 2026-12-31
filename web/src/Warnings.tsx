import { useEffect, useRef, useState } from "react";
import type { TripView, Warning } from "../../shared/types.ts";
import { weekdayText } from "../../shared/dates.ts";
import { api } from "./api.ts";
import { nameOf, useTrip } from "./ctx.ts";
import { Credit } from "./Credit.tsx";
import { Btn, Icon, Sheet } from "./ui.tsx";
import { Whos } from "./Who.tsx";

/** What's still ahead of what looks like a mistake about getting around. */
export const warningsLeft = (trip: TripView, day: string): Warning[] => (trip.warnings ?? []).filter((w) => !w.day || w.day >= day);

/** Rows for "Check these". Each is short, and says why when it's pressed (the owner's choice, 31 December 2026, over all of it on the list). */
export function WarningRows({ list }: { list: Warning[] }) {
  const { trip, me } = useTrip();
  // One person is named once: by the title, when it says who, or by "You".
  const unnamed = (w: Warning) => w.who.length > 1 || w.who.some((id) => id !== me.id && !w.title.includes(nameOf(trip, id)));
  const [open, setOpen] = useState<string | null>(null);
  const shown = list.find((w) => w.key === open);
  return (
    <>
      {list.map((w) => <li key={w.key}><button type="button" className="line" onClick={() => setOpen(w.key)}>
        <span className="grow"><b>{w.title}</b>{w.facts.map((f) => <span key={f} className="soft">{f}</span>)}{unnamed(w) && <Whos ids={w.who} />}</span><Icon name="next" />
      </button></li>)}
      {shown && <WarningSheet warning={shown} onClose={() => setOpen(null)} />}
    </>
  );
}

function WarningSheet({ warning: w, onClose }: { warning: Warning; onClose: () => void }) {
  const { trip, act } = useTrip();
  const T = `#/t/${trip.id}`, stay = trip.stays.find((s) => s.id === w.stayId);
  const about = [
    ...trip.items.filter((i) => w.items.includes(i.id)).map((i) => ({ href: `${T}/item/${i.id}`, title: i.title, fact: i.from && i.to ? `${i.from} to ${i.to}` : i.place })),
    ...(stay ? [{ href: `${T}/house/${stay.id}`, title: stay.title, fact: stay.town || stay.address }] : []),
    ...(w.personId ? [{ href: `${T}/people`, title: "Who's coming", fact: "" }] : []),
  ];
  return (
    <Sheet title={w.title} unsaved={false} onClose={onClose}>
      <div>{w.day && <p><b>{weekdayText(w.day)}</b></p>}{w.why.map((x) => <p key={x}>{x}</p>)}</div>
      {w.drive && <Credit />}
      <ul className="rows">{about.map((a) => <li key={a.href}><a className="line" href={a.href}><span className="grow"><b>{a.title}</b>{a.fact && <span className="soft">{a.fact}</span>}</span><Icon name="next" /></a></li>)}</ul>
      <div className="stack tight">
        <Btn onClick={async () => { if (await act("PUT", "/fine", { key: w.key }, "Taken off the list")) onClose(); }}>This is fine</Btn>
        <p className="hint">Takes it off the list for every planner.{!w.personId && ` It comes back if ${stay ? (w.items.length ? "the times or the place change" : "the place changes") : "the times change"}.`}</p>
      </div>
    </Sheet>
  );
}

/** What would look like a mistake about what's in the form, before it's saved. Nothing is said while it isn't known, or with no signal. */
export function CheckFirst({ id, body }: { id?: string; body: Record<string, unknown> }) {
  const { trip } = useTrip();
  const [said, setSaid] = useState<Pick<TripView, "warnings" | "unsure">>({});
  const turn = useRef(0);
  // What it's called doesn't matter for this, and it's often typed last.
  const asked = JSON.stringify({ ...body, title: String(body.title ?? "").trim() || "This" });
  useEffect(() => {
    const mine = ++turn.current;
    if (!body.day || !body.at) { setSaid({}); return; }
    const wait = setTimeout(() => {
      api<typeof said>("POST", `/trips/${trip.id}/items/check`, { ...JSON.parse(asked), id }, 8000).then((r) => { if (mine === turn.current) setSaid(r); }, () => { if (mine === turn.current) setSaid({}); });
    }, 700);
    return () => { clearTimeout(wait); turn.current++; };
  }, [asked, id, trip.id]);
  const why = Object.values(said.unsure ?? {})[0], list = said.warnings ?? [];
  return (
    <div role="status" className={list.length || why ? "stack tight" : ""}>
      {list.map((w) => <div key={w.key} className="note off"><b>{w.title}</b><p>{w.brief}</p></div>)}
      {list.some((w) => w.drive) && <Credit />}
      {why && <p className="hint">{why}</p>}
    </div>
  );
}
