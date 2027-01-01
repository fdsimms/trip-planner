import { useState } from "react";
import type { Person, Stop, StopWants, Wants } from "../../shared/types.ts";
import { differsText, onlyDifferent, stopsToAsk, WANT_KEYS } from "../../shared/wants.ts";
import { useTrip } from "./ctx.ts";
import { leftText, WANTS_LEFT, WantsChoices } from "./screens/WantsPage.tsx";
import { Btn, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

/** What's different at one stop, under what they want everywhere. `person` is whoever it's about, who may be somebody a planner is asking. */
export function StopRows({ person, w, onChange }: { person: Person; w: Partial<Wants>; onChange: (w: Partial<Wants>) => void }) {
  const { trip } = useTrip();
  const [open, setOpen] = useState<Stop | null>(null);
  const stops = stopsToAsk(trip, person, w), theirs = person.id !== trip.me;
  if (!stops.length) return null;
  const save = (stop: Stop, there: StopWants) => {
    const { [stop.id]: _was, ...rest } = w.at ?? {}, now = onlyDifferent(w, there);
    onChange({ ...w, at: Object.keys(now).length ? { ...rest, [stop.id]: now } : rest });
    setOpen(null);
  };
  return (
    <section className="stack tight">
      <h2>Different at one stop?</h2>
      <ul className="rows">{stops.map((s) => {
        const said = differsText(onlyDifferent(w, w.at?.[s.id]), theirs);
        return <li key={s.id}><button type="button" className="line" onClick={() => setOpen(s)}><span className="grow"><b>{s.name}</b>{(said.length ? said : ["Same as everywhere"]).map((t) => <span key={t} className="soft">{t}</span>)}</span><span className="see">Change</span></button></li>;
      })}</ul>
      {open && <AtStop stop={open} person={person} theirs={theirs} w={w} onSave={(there) => save(open, there)} onClose={() => setOpen(null)} />}
    </section>
  );
}

function AtStop({ stop, person, theirs, w, onSave, onClose }: { stop: Stop; person: Person; theirs: boolean; w: Partial<Wants>; onSave: (there: StopWants) => void; onClose: () => void }) {
  const [there, setThere] = useState<Partial<Wants>>(() => ({ ...Object.fromEntries(WANT_KEYS.map((k) => [k, w[k]])), ...w.at?.[stop.id] }));
  const [, edited] = useOpened(there), left = WANTS_LEFT(there, true);
  return (
    <Sheet title={theirs ? `What does ${person.name} want in ${stop.name}?` : `What do you want in ${stop.name}?`} unsaved={edited} onClose={onClose}>
      <p>Change only what's different there.</p>
      <WantsChoices w={there} person={person} stop={stop} onChange={setThere} />
      <Btn kind="main" disabled={left > 0} onClick={() => onSave(there)}>{left ? leftText(there, left) : "Save"}</Btn>
      {Object.keys(onlyDifferent(w, w.at?.[stop.id])).length > 0 && <Btn kind="ghost" onClick={() => onSave({})}>Same as everywhere</Btn>}
    </Sheet>
  );
}
