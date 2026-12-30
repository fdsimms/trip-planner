import { useState } from "react";
import { rangeText } from "../../shared/dates.ts";
import { headingFor } from "../../shared/stops.ts";
import type { Stop } from "../../shared/types.ts";
import { changed } from "../../shared/edits.ts";
import { useTrip } from "./ctx.ts";
import { Btn, Field, Icon, Remove, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

/** Over a day on the plan, where the stop changes. */
export function StopHeading({ days, at }: { days: string[]; at: number }) {
  const { trip } = useTrip();
  const h = headingFor(trip.stops, days, at);
  if (!h) return null;
  if (typeof h === "string") return <header className="stophead"><h2>{h === "between" ? "Between stops" : "After the last stop"}</h2></header>;
  return <header className="stophead"><h2>{h.name}</h2><p className="soft">{rangeText(h.firstDay, h.lastDay)}</p></header>;
}

/** For a planner whose places are in different towns and who hasn't named any stops, since those are in Trip settings, where nobody looks for them. */
export function StopsHint() {
  const { trip, planner } = useTrip();
  const [open, setOpen] = useState(false);
  const towns = new Set(trip.stays.filter((s) => s.booked && s.town).map((s) => s.town.trim().toLowerCase()));
  if (open) return <StopsSheet onClose={() => setOpen(false)} />;
  if (!planner || trip.stops?.length || towns.size < 2) return null;
  return <Btn kind="ghost" onClick={() => setOpen(true)}>Name the stops on this trip</Btn>;
}

/** For planners: the stops there are, and adding one. */
export function StopsSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTrip();
  const [editing, setEditing] = useState<Stop | "new" | null>(null);
  if (editing) return <StopForm stop={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />;
  const stops = trip.stops ?? [];
  return (
    <Sheet title="Stops" unsaved={false} onClose={onClose}>
      <p>{trip.startsOn ? "Name each part of a trip that moves around, such as a city. Days shows the names." : "Pick the trip's dates first, then add the stops."}</p>
      <ul className="rows">{stops.map((s) => <li key={s.id}><button type="button" className="line" onClick={() => setEditing(s)}><span className="grow"><b>{s.name}</b><span className="soft">{rangeText(s.firstDay, s.lastDay)}</span></span><Icon name="next" /></button></li>)}</ul>
      {trip.startsOn && <Btn kind="main" onClick={() => setEditing("new")}>Add a stop</Btn>}
    </Sheet>
  );
}

function StopForm({ stop, onClose }: { stop?: Stop; onClose: () => void }) {
  const { trip, act } = useTrip();
  const [f, setF] = useState({ name: stop?.name ?? "", firstDay: stop?.firstDay ?? "", lastDay: stop?.lastDay ?? "" });
  const [was, edited] = useOpened(f);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const days = { type: "date", min: trip.startsOn ?? "", max: trip.endsOn ?? "" };
  return (
    <Sheet title={stop ? "Change this stop" : "Add a stop"} unsaved={edited} onClose={onClose}>
      <Field label="Name" value={f.name} onChange={set("name")} placeholder="e.g. The old town" />
      <div className="two"><Field label="First day" {...days} value={f.firstDay} onChange={set("firstDay")} /><Field label="Last day" {...days} value={f.lastDay} onChange={set("lastDay")} /></div>
      <Btn kind="main" onClick={async () => { if (await act(stop ? "PATCH" : "POST", stop ? `/stops/${stop.id}` : "/stops", stop ? changed(was, f) : f, stop ? "Saved" : "Added")) onClose(); }}>{stop ? "Save" : "Add"}</Btn>
      {stop && <Remove label="Remove this stop" sure={`Remove ${stop.name}? The plan on its days stays.`} onRemove={async () => { if (await act("DELETE", `/stops/${stop.id}`, undefined, "Removed")) onClose(); }} />}
    </Sheet>
  );
}
