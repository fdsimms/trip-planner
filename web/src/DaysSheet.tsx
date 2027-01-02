import { useState } from "react";
import { outsideDays } from "../../shared/rules.ts";
import { changed } from "../../shared/edits.ts";
import { useTrip } from "./ctx.ts";
import { MovePlan, movesAtFirst, toMove } from "./MovePlan.tsx";
import { Btn, Field, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

/** A planner setting the first and last day themselves, from Trip dates. */
export function DaysSheet({ title, onClose }: { title: string; onClose: () => void }) {
  const { trip, act } = useTrip();
  const [f, setF] = useState({ startsOn: trip.startsOn ?? "", endsOn: trip.endsOn ?? "" });
  const [was, edited] = useOpened(f);
  const clears = !trip.startsOn && !f.startsOn && !f.endsOn;
  // What they picked, or what fits how the dates changed until they have.
  const [picked, setPicked] = useState<boolean | null>(null);
  const asks = !!toMove(trip, f.startsOn, f.endsOn), moves = asks && (picked ?? movesAtFirst(trip, f.startsOn, f.endsOn));
  const lost = f.startsOn && f.endsOn ? outsideDays(trip.items, f.startsOn, f.endsOn).length : 0;
  return (
    <Sheet title={title} unsaved={edited} onClose={onClose}>
      <div className="two"><Field label="First day" type="date" clearable={!trip.startsOn} value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /><Field label="Last day" type="date" clearable={!trip.startsOn} min={f.startsOn} value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></div>
      {clears && <p className="hint">Leave the days empty while you're still choosing dates.</p>}
      {asks && <MovePlan trip={trip} from={f.startsOn} to={f.endsOn} moves={moves} onChange={setPicked} />}
      {!asks && lost > 0 && <p className="note off">{lost === 1 ? "1 thing is" : `${lost} things are`} planned outside these days. {lost === 1 ? "It" : "They"} will go back to Ideas, keeping {lost === 1 ? "its" : "their"} times.</p>}
      <Btn kind="main" onClick={async () => { if (await act("PATCH", "", { ...changed(was, f, [["startsOn", "endsOn"]]), ...(moves ? { movePlan: true } : {}) }, "Saved")) onClose(); }}>Save</Btn>
    </Sheet>
  );
}
