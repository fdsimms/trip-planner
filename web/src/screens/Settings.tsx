import { useState } from "react";
import { offeredCurrencies, usedCurrencies } from "../../../shared/costs.ts";
import { outsideDays } from "../../../shared/rules.ts";
import { CURRENCIES, CURRENCY_NAMES } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { datesText, go, useTrip } from "../ctx.ts";
import { Btn, Field, Head, Remove, Sheet } from "../ui.tsx";
import { StopsSheet } from "../Stops.tsx";
import { ScenePicker } from "../ScenePicker.tsx";
import { ZonePicker } from "../ZonePicker.tsx";
import { LineButton, LineLink } from "../Lines.tsx";
import { changed } from "../../../shared/edits.ts";
import { useOpened } from "../unsaved.ts";

/** Under More, for planners: what gets set up once. */
export function Settings() {
  const { trip } = useTrip();
  const [sheet, setSheet] = useState<"trip" | "currencies" | "stops" | null>(null);
  const T = `#/t/${trip.id}`;
  return (
    <>
      <Head title="Trip settings" back={`${T}/more`} />
      <div className="stack narrow">
        <ul className="rows">
          <li><LineButton name="Name and drawing" note={trip.title} onClick={() => setSheet("trip")} /></li>
          <li><LineLink href={`${T}/dates`} name="Trip dates" note={datesText(trip)} /></li>
          <li><LineButton name="Stops" note={trip.stops?.length ? trip.stops.map((s) => s.name).join(", ") : "For a trip that moves around"} onClick={() => setSheet("stops")} /></li>
          <li><LineButton name="Currencies" note={offeredCurrencies(trip).join(", ")} onClick={() => setSheet("currencies")} /></li>
        </ul>
      </div>
      {sheet === "stops" && <StopsSheet onClose={() => setSheet(null)} />}
      {sheet === "currencies" && <CurrencySheet onClose={() => setSheet(null)} />}
      {sheet === "trip" && <TripSheet onClose={() => setSheet(null)} />}
    </>
  );
}

function CurrencySheet({ onClose }: { onClose: () => void }) {
  const { trip, act } = useTrip();
  const used = usedCurrencies(trip);
  const [picked, setPicked] = useState(offeredCurrencies(trip));
  const [was, edited] = useOpened(picked);
  return (
    <Sheet title="Currencies" unsaved={edited} onClose={onClose}>
      <p>Pick the ones you'll pay in. Money forms offer only these.</p>
      <div className="choice wrap">{CURRENCIES.map((c) => <button type="button" key={c} aria-label={CURRENCY_NAMES[c]} aria-pressed={picked.includes(c)} disabled={used.includes(c)} onClick={() => setPicked(picked.includes(c) ? picked.filter((x) => x !== c) : [...picked, c])}>{c}</button>)}</div>
      <ul>{CURRENCIES.map((c) => <li key={c} className="soft">{c}: {CURRENCY_NAMES[c]}</li>)}</ul>
      {used.length > 0 && <p className="hint">{used.join(", ")} can't be turned off, because something on the trip is already in {used.length === 1 ? "it" : "them"}.</p>}
      <Btn kind="main" disabled={!picked.length} onClick={async () => { if (await act("PATCH", "", { currencies: picked, was: { currencies: was } }, "Saved")) onClose(); }}>Save</Btn>
    </Sheet>
  );
}

function TripSheet({ onClose }: { onClose: () => void }) {
  const { trip, act, say } = useTrip();
  const [f, setF] = useState({ title: trip.title, startsOn: trip.startsOn ?? "", endsOn: trip.endsOn ?? "", timeZone: trip.timeZone ?? "", timeChanges: trip.timeChanges ?? [] });
  const [scene, setScene] = useState(trip.scene);
  const body = { ...f, scene };
  const [was, edited] = useOpened(body);
  const clears = !trip.startsOn && !f.startsOn && !f.endsOn;
  const lost = f.startsOn && f.endsOn ? outsideDays(trip.items, f.startsOn, f.endsOn).length : 0;
  return (
    <Sheet title="Change the trip" unsaved={edited} onClose={onClose}>
      <Field label="Where you're going" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <ScenePicker value={scene} onChange={setScene} />
      <div className="two"><Field label="First day" type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /><Field label="Last day" type="date" min={f.startsOn} value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></div>
      {clears && <p className="hint">Leave the days empty while you're still choosing dates.</p>}
      <ZonePicker value={f.timeZone} changes={f.timeChanges} from={f.startsOn} to={f.endsOn} onChange={(timeZone, timeChanges) => setF({ ...f, timeZone, timeChanges })} />
      {lost > 0 && <p className="note off">{lost === 1 ? "1 thing is" : `${lost} things are`} planned outside these days. {lost === 1 ? "It" : "They"} will go back to Ideas, keeping {lost === 1 ? "its" : "their"} times.</p>}
      <Btn kind="main" onClick={async () => { if (await act("PATCH", "", changed(was, body, [["startsOn", "endsOn"], ["timeZone", "timeChanges"]]), "Saved")) onClose(); }}>Save</Btn>
      <Remove label="Delete this trip" sure={`Delete ${trip.title}${trip.people.length > 1 ? ` for all ${trip.people.length} people` : ""}? The places, the plan, the lists and the costs go with it, and it can't be brought back.`}
        onRemove={async () => { try { await api("DELETE", `/trips/${trip.id}`); go("/"); } catch (e) { say((e as Error).message, true); } }} />
    </Sheet>
  );
}
