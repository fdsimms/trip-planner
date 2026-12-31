import { Who } from "./Who.tsx";
import { useState } from "react";
import { payers } from "../../shared/asked.ts";
import { pursesOf, sharing } from "../../shared/purse.ts";
import { useTrip } from "./ctx.ts";
import { Btn, Choice, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

/** Who somebody shares their money with, such as a couple. A planner can say it for anyone. */
export function ShareSheet({ onClose }: { onClose: () => void }) {
  const { trip, me, planner, act } = useTrip();
  const purses = pursesOf(trip.people, me.id), withThem = (id: string) => sharing(purses, id).filter((x) => x !== id);
  const [person, setPerson] = useState(me.id);
  const [picked, setPicked] = useState(withThem(me.id));
  const [, edited] = useOpened([person, ...picked]);
  const people = payers(trip.people);
  return (
    <Sheet title="Sharing money" unsaved={edited} onClose={onClose}>
      <p>For a couple, or a family with one wallet. You pay and get paid back together.</p>
      {planner && <Choice label="Who is it about?" value={person} options={people.map((p) => [p.id, <Who id={p.id} you="Me" />] as const)} onChange={(id) => { setPerson(id); setPicked(withThem(id)); }} />}
      <div className="field" role="group" aria-label="Who they share money with"><span className="label">{person === me.id ? "Who do you share money with?" : `Who does ${people.find((p) => p.id === person)!.name} share money with?`}</span>
        <div className="choice wrap">{people.filter((p) => p.id !== person).map((p) => <button type="button" key={p.id} aria-pressed={picked.includes(p.id)} onClick={() => setPicked(picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id])}><Who id={p.id} you="Me" /></button>)}</div>
        {!picked.length && <p className="hint">Nobody. Each pays for themselves.</p>}
      </div>
      <Btn kind="main" onClick={async () => { if (await act("PUT", "/purse", { person, with: picked }, "Saved")) onClose(); }}>Save</Btn>
    </Sheet>
  );
}
