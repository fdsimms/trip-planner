import { useState } from "react";
import type { Wants } from "../../../shared/types.ts";
import { go, nameOf, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head } from "../ui.tsx";
import { useOpened, useUnsaved } from "../unsaved.ts";
import { StopRows } from "../StopWants.tsx";
import { stopsToAsk } from "../../../shared/wants.ts";

export const WANTS_TEXT = {
  around: { nature: "Nature, not a town", town: "In a town", either: "Either is fine" },
  neighbors: { far: "Not close by", fine: "Neighbors are fine" },
  stairs: { few: "As few as possible", fine: "Stairs are fine" },
  shower: { own: "My own", fine: "Sharing is fine" },
} as const;
/** The same, when it's about somebody else. */
export const THEIR_SHOWER = { ...WANTS_TEXT.shower, own: "Their own" } as const;
const pairs = <K extends keyof typeof WANTS_TEXT>(k: K) => Object.entries(WANTS_TEXT[k]) as [Wants[K], string][];

const KEYS = ["around", "neighbors", "stairs", "shower"] as const;
export const WANTS_LEFT = (w: Partial<Wants>): number => KEYS.filter((k) => !w[k]).length;
/** The four choices, for yourself or for somebody a planner is asking. */
export function WantsChoices({ w, theirs = false, onChange }: { w: Partial<Wants>; theirs?: boolean; onChange: (w: Partial<Wants>) => void }) {
  return (
    <>
      <Choice label="Around the place" value={w.around} options={pairs("around")} onChange={(around) => onChange({ ...w, around })} />
      <Choice label="Other houses" value={w.neighbors} options={pairs("neighbors")} onChange={(neighbors) => onChange({ ...w, neighbors })} />
      <Choice label="Stairs" value={w.stairs} options={pairs("stairs")} onChange={(stairs) => onChange({ ...w, stairs })} />
      <Choice label="Shower" value={w.shower} options={theirs ? (Object.entries(THEIR_SHOWER) as [Wants["shower"], string][]) : pairs("shower")} onChange={(shower) => onChange({ ...w, shower })} />
    </>
  );
}

export function WantsPage() {
  const { trip, me, act } = useTrip();
  const [w, setW] = useState<Partial<Wants>>(me.wants ?? {});
  const [more, setMore] = useState(me.wants?.more ?? "");
  useUnsaved(useOpened({ w, more })[1]);
  const left = WANTS_LEFT(w), asks = stopsToAsk(trip, me, w).length > 0;
  const planners = trip.people.filter((p) => p.planner && p.id !== me.id).map((p) => p.name).join(" and ");
  return (
    <>
      <Head title="What do you want in a place to stay?" back={`#/t/${trip.id}`} />
      <div className="stack narrow">
        <p>We'll check every place for these and tell you when one doesn't match.{planners && ` Only ${planners} can see what you pick.`}</p>
        {me.wantsBy && <p className="note"><b>{nameOf(trip, me.wantsBy)} answered this for you.</b> Change anything that isn't right, then save it.</p>}
        {asks ? <section className="stack"><h2>Everywhere on the trip</h2><WantsChoices w={w} onChange={setW} /></section> : <WantsChoices w={w} onChange={setW} />}
        <StopRows person={me} w={w} onChange={setW} />
        <Field label="Anything else?" optional area maxLength={400} value={more} onChange={(e) => setMore(e.target.value)} placeholder="e.g. A view of the water, and it has to be quiet" />
        <Btn kind="main" disabled={left > 0} onClick={async () => { if (await act("PATCH", `/people/${me.id}`, { wants: { ...w, at: w.at ?? {}, more } }, "Saved")) go(`/t/${trip.id}`); }}>{left ? `${left} more to pick` : "Save"}</Btn>
      </div>
    </>
  );
}
