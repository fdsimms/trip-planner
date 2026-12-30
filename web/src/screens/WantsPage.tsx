import { useState } from "react";
import type { Wants } from "../../../shared/types.ts";
import { go, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head } from "../ui.tsx";
import { useOpened, useUnsaved } from "../unsaved.ts";

export const WANTS_TEXT = {
  around: { nature: "Nature, not a town", town: "In a town", either: "Either is fine" },
  neighbors: { far: "Not close by", fine: "Neighbors are fine" },
  stairs: { few: "As few as possible", fine: "Stairs are fine" },
  shower: { own: "My own", fine: "Sharing is fine" },
} as const;
const pairs = <K extends keyof typeof WANTS_TEXT>(k: K) => Object.entries(WANTS_TEXT[k]) as [Wants[K], string][];

export function WantsPage() {
  const { trip, me, act } = useTrip();
  const [w, setW] = useState<Partial<Wants>>(me.wants ?? {});
  const [more, setMore] = useState(me.wants?.more ?? "");
  useUnsaved(useOpened({ w, more })[1]);
  const left = (["around", "neighbors", "stairs", "shower"] as const).filter((k) => !w[k]).length;
  const planners = trip.people.filter((p) => p.planner && p.id !== me.id).map((p) => p.name).join(" and ");
  return (
    <>
      <Head title="What do you want in a place to stay?" back={`#/t/${trip.id}`} />
      <div className="stack narrow">
        <p>We'll check every place for these and tell you when one doesn't match.{planners && ` Only ${planners} can see what you pick.`}</p>
        <Choice label="Around the place" value={w.around} options={pairs("around")} onChange={(around) => setW({ ...w, around })} />
        <Choice label="Other houses" value={w.neighbors} options={pairs("neighbors")} onChange={(neighbors) => setW({ ...w, neighbors })} />
        <Choice label="Stairs" value={w.stairs} options={pairs("stairs")} onChange={(stairs) => setW({ ...w, stairs })} />
        <Choice label="Shower" value={w.shower} options={pairs("shower")} onChange={(shower) => setW({ ...w, shower })} />
        <Field label="Anything else?" optional area maxLength={400} value={more} onChange={(e) => setMore(e.target.value)} placeholder="e.g. A view of the water, and it has to be quiet" />
        <Btn kind="main" disabled={left > 0} onClick={async () => { if (await act("PATCH", `/people/${me.id}`, { wants: { ...w, more } }, "Saved")) go(`/t/${trip.id}`); }}>{left ? `${left} more to pick` : "Save"}</Btn>
      </div>
    </>
  );
}
