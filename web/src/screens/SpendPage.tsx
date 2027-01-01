import { useState } from "react";
import { isSaid } from "../../../shared/spend.ts";
import type { Spend } from "../../../shared/types.ts";
import { go, nameOf, useTrip } from "../ctx.ts";
import { SpendChoice } from "../SpendChoice.tsx";
import { Btn, Head } from "../ui.tsx";
import { useOpened, useUnsaved } from "../unsaved.ts";
import { WantsPage } from "./WantsPage.tsx";

/** One question, for somebody who said what they want in a place before this was part of it. Anyone else is asked all of it at once. */
export function SpendPage() {
  const { trip, me, act } = useTrip();
  const [spend, setSpend] = useState<Spend | undefined>(me.wants?.spend), by = me.wants?.spendBy;
  useUnsaved(useOpened(spend)[1]);
  if (!me.wants || me.wantsBy) return <WantsPage />;
  const ready = isSaid(spend);
  return (
    <>
      <Head title="What can you spend on places to stay?" back={`#/t/${trip.id}`} />
      <div className="stack narrow">
        {by && <p className="note"><b>{nameOf(trip, by)} answered this for you.</b> Change it if it isn't right, then save it.</p>}
        <SpendChoice asked spend={spend} person={me} onChange={setSpend} />
        <Btn kind="main" disabled={!ready} onClick={async () => { if (await act("PATCH", `/people/${me.id}`, { spend }, "Saved")) go(`/t/${trip.id}`); }}>{ready ? "Save" : spend ? "Type an amount" : "Pick one"}</Btn>
      </div>
    </>
  );
}
