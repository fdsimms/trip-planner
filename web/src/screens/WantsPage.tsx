import { useState } from "react";
import { isSaid } from "../../../shared/spend.ts";
import type { Person, Stop, Wants } from "../../../shared/types.ts";
import { go, nameOf, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head } from "../ui.tsx";
import { useOpened, useUnsaved } from "../unsaved.ts";
import { SpendChoice, whoSees } from "../SpendChoice.tsx";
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
/** How many are left. `saved` is that they answered before, so what they can spend isn't needed to change the rest: that's asked on Home (shared/remind.ts). */
export const WANTS_LEFT = (w: Partial<Wants>, saved: boolean): number => KEYS.filter((k) => !w[k]).length + Number(w.spend ? !isSaid(w.spend) : !saved);
/** What's on the button while it can't be saved. An amount is typed, not picked. */
export const leftText = (w: Partial<Wants>, left: number): string => (left === 1 && w.spend && !isSaid(w.spend) ? "Type an amount" : `${left} more to pick`);
/** The five choices, for yourself or for somebody a planner is asking. `stop` is for what's different there. */
export function WantsChoices({ w, person, stop, onChange }: { w: Partial<Wants>; person: Person; stop?: Stop; onChange: (w: Partial<Wants>) => void }) {
  const theirs = person.id !== useTrip().trip.me;
  return (
    <>
      <Choice label="Around the place" value={w.around} options={pairs("around")} onChange={(around) => onChange({ ...w, around })} />
      <Choice label="Other houses" value={w.neighbors} options={pairs("neighbors")} onChange={(neighbors) => onChange({ ...w, neighbors })} />
      <Choice label="Stairs" value={w.stairs} options={pairs("stairs")} onChange={(stairs) => onChange({ ...w, stairs })} />
      <Choice label="Shower" value={w.shower} options={theirs ? (Object.entries(THEIR_SHOWER) as [Wants["shower"], string][]) : pairs("shower")} onChange={(shower) => onChange({ ...w, shower })} />
      <SpendChoice spend={w.spend} person={person} stop={stop} onChange={(spend) => onChange({ ...w, spend })} />
    </>
  );
}

export function WantsPage() {
  const { trip, me, act } = useTrip();
  const [w, setW] = useState<Partial<Wants>>(me.wants ?? {});
  const [more, setMore] = useState(me.wants?.more ?? "");
  useUnsaved(useOpened({ w, more })[1]);
  const left = WANTS_LEFT(w, !!me.wants), asks = stopsToAsk(trip, me, w).length > 0;
  const sees = whoSees(trip, me);
  return (
    <>
      <Head title="What do you want in a place to stay?" back={`#/t/${trip.id}`} />
      <div className="stack narrow">
        <p>We'll check every place for these and tell you when one doesn't match.{sees && ` Only ${sees} can see what you pick.`}</p>
        {me.wantsBy && <p className="note"><b>{nameOf(trip, me.wantsBy)} answered this for you.</b> Change anything that isn't right, then save it.</p>}
        {!me.wantsBy && me.wants?.spendBy && <p className="note"><b>{nameOf(trip, me.wants.spendBy)} answered what you can spend.</b> Change it if it isn't right, then save it.</p>}
        {asks ? <section className="stack"><h2>Everywhere on the trip</h2><WantsChoices w={w} person={me} onChange={setW} /></section> : <WantsChoices w={w} person={me} onChange={setW} />}
        <StopRows person={me} w={w} onChange={setW} />
        <Field label="Anything else?" optional area maxLength={400} value={more} onChange={(e) => setMore(e.target.value)} placeholder="e.g. A view of the water, and it has to be quiet" />
        <Btn kind="main" disabled={left > 0} onClick={async () => { if (await act("PATCH", `/people/${me.id}`, { wants: { ...w, at: w.at ?? {}, more } }, "Saved")) go(`/t/${trip.id}`); }}>{left ? leftText(w, left) : "Save"}</Btn>
      </div>
    </>
  );
}
