import { useState } from "react";
import { type Ahead, askHome } from "../../shared/tomorrow.ts";
import { useTrip } from "./ctx.ts";
import { Rows } from "./Facts.tsx";
import { Btn, Field, Icon, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

// Where somebody sets out from, so the app can say when to leave for the first thing they travel on (the owner's choice, 1 January 2027). Nobody else is ever sent
// it: not planners, and not Claude.

/** On Home the day before, under when to be there (the owner's pick, the same day, over a row under Travel from the start). */
export function AskHome({ ahead }: { ahead: Ahead }) {
  const { trip, me } = useTrip();
  const [open, setOpen] = useState(false);
  const ask = askHome(trip, me, ahead);
  return (
    <>
      {ask && <ul className="rows"><li><button type="button" className="line" onClick={() => setOpen(true)}>
        <span className="grow"><b>{ask === "add" ? "When should you leave home?" : "We can't say when to leave home"}</b><span className="soft">{ask === "add" ? "Add where you're leaving from" : trip.homeLost}</span></span><Icon name="next" />
      </button></li></ul>}
      {open && <HomeSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** Under Travel once it's there, to change it or take it off. */
export function HomeRow() {
  const { trip } = useTrip();
  const [open, setOpen] = useState(false);
  return (
    <>
      {trip.home && <li><button type="button" className="line" onClick={() => setOpen(true)}>
        <span className="dot drive"><Icon name="drive" size={20} /></span><span className="grow"><b>Where you're leaving from</b><span className="soft">{trip.home}</span>{trip.homeLost && <span className="soft">{trip.homeLost}</span>}<span className="soft">Only you can see this</span></span><Icon name="next" />
      </button></li>}
      {open && <HomeSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function HomeSheet({ onClose }: { onClose: () => void }) {
  const { trip, me, act } = useTrip();
  const [home, setHome] = useState(trip.home ?? "");
  const [, edited] = useOpened(home);
  const save = async (to: string) => { if (await act("PATCH", `/people/${me.id}`, { home: to }, to ? "Saved" : "Taken off")) onClose(); };
  return (
    <Sheet title="Where you're leaving from" unsaved={edited} onClose={onClose}>
      <Field label="Address or neighborhood" maxLength={200} autoComplete="street-address" value={home} onChange={(e) => setHome(e.target.value)} placeholder="e.g. Maple Heights, Toronto" hint="A neighborhood is enough. The time will be less exact." />
      <Rows rows={[
        { label: "Who can see it", value: "Only you" },
        { label: "Who can't", value: "Planners, the group and Claude" },
        { label: "What it's for", value: "Telling you when to leave" },
        { label: "Sent to", value: "Geoapify, without your name" },
      ]} />
      <Btn kind="main" disabled={!home.trim()} onClick={() => save(home.trim())}>Save</Btn>
      {trip.home && <Btn kind="ghost" onClick={() => save("")}>Take this off</Btn>}
    </Sheet>
  );
}
