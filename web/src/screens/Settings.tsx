import { useState } from "react";
import { offeredCurrencies, usedCurrencies } from "../../../shared/costs.ts";
import { MovePlan, movesAtFirst, toMove } from "../MovePlan.tsx";
import { outsideDays } from "../../../shared/rules.ts";
import { CURRENCIES, CURRENCY_NAMES, type Currency } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { zoneCity } from "../../../shared/dates.ts";
import { datesText, go, useTrip } from "../ctx.ts";
import { Btn, Field, Head, Sheet } from "../ui.tsx";
import { StopsSheet } from "../Stops.tsx";
import { PhotoPick, type PickedPhoto } from "../TripPhoto.tsx";
import { ScenePicker } from "../ScenePicker.tsx";
import { ZonePicker } from "../ZonePicker.tsx";
import { LineButton, LineLink } from "../Lines.tsx";
import { changed } from "../../../shared/edits.ts";
import { useOpened } from "../unsaved.ts";

/** Under More, for planners: what gets set up once. */
export function Settings() {
  const { trip } = useTrip();
  const [sheet, setSheet] = useState<"trip" | "currencies" | "stops" | "zone" | "delete" | null>(null);
  const T = `#/t/${trip.id}`;
  return (
    <>
      <Head title="Trip settings" back={`${T}/more`} />
      <div className="stack narrow">
        <ul className="rows">
          <li><LineButton name="Name, dates, photo and drawing" note={trip.title} onClick={() => setSheet("trip")} /></li>
          <li><LineLink href={`${T}/dates`} name="Trip dates" note={datesText(trip)} /></li>
          <li><LineButton name="Time zone" note={trip.timeZone ? [trip.timeZone, ...(trip.timeChanges ?? []).map((c) => c.zone)].map(zoneCity).join(", then ") : "Each phone's own"} onClick={() => setSheet("zone")} /></li>
          <li><LineButton name="Stops" note={trip.stops?.length ? trip.stops.map((s) => s.name).join(", ") : "For trips to more than one city"} onClick={() => setSheet("stops")} /></li>
          <li><LineButton name="Currencies" note={offeredCurrencies(trip).join(", ")} onClick={() => setSheet("currencies")} /></li>
          <li><LineButton name="Delete this trip" note="For everyone" onClick={() => setSheet("delete")} /></li>
        </ul>
      </div>
      {sheet === "stops" && <StopsSheet onClose={() => setSheet(null)} />}
      {sheet === "currencies" && <CurrencySheet onClose={() => setSheet(null)} />}
      {sheet === "zone" && <ZoneSheet onClose={() => setSheet(null)} />}
      {sheet === "delete" && <DeleteSheet onClose={() => setSheet(null)} />}
      {sheet === "trip" && <TripSheet onClose={() => setSheet(null)} />}
    </>
  );
}

function CurrencySheet({ onClose }: { onClose: () => void }) {
  const { trip, act } = useTrip();
  const used = usedCurrencies(trip);
  const [picked, setPicked] = useState(offeredCurrencies(trip));
  const [was, edited] = useOpened(picked);
  const others = CURRENCIES.filter((c) => !picked.includes(c)).sort((a, b) => CURRENCY_NAMES[a].localeCompare(CURRENCY_NAMES[b]));
  return (
    <Sheet title="Currencies" unsaved={edited} onClose={onClose}>
      <p>Pick the ones you'll pay in. Money forms offer only these.</p>
      <ul className="rows">{CURRENCIES.filter((c) => picked.includes(c)).map((c) => (
        <li key={c} className="line"><span className="grow"><b>{CURRENCY_NAMES[c]}</b><span className="soft">{c}</span></span>{!used.includes(c) && <Btn kind="ghost" aria-label={`Take off ${CURRENCY_NAMES[c]}`} onClick={() => setPicked(picked.filter((x) => x !== c))}>Take off</Btn>}</li>
      ))}</ul>
      <label className="field"><span className="label">Add another</span>
        <select value="" onChange={(e) => setPicked([...picked, e.target.value as Currency])}><option value="">Pick a currency</option>{others.map((c) => <option key={c} value={c}>{CURRENCY_NAMES[c]}</option>)}</select>
      </label>
      {used.length > 0 && <p className="hint">{used.join(", ")} can't be taken off, because something on the trip is already in {used.length === 1 ? "it" : "them"}.</p>}
      <Btn kind="main" disabled={!picked.length} onClick={async () => { if (await act("PATCH", "", { currencies: picked, was: { currencies: was } }, "Saved")) onClose(); }}>Save</Btn>
    </Sheet>
  );
}

function TripSheet({ onClose }: { onClose: () => void }) {
  const { trip, act } = useTrip();
  const [f, setF] = useState({ title: trip.title, startsOn: trip.startsOn ?? "", endsOn: trip.endsOn ?? "" });
  const [scene, setScene] = useState(trip.scene);
  const [photo, setPhoto] = useState<PickedPhoto>(null);
  const [photoAt, setPhotoAt] = useState(trip.photo?.at ?? 50);
  const body = { ...f, scene, photoAt };
  const [was, edited] = useOpened(body);
  const clears = !trip.startsOn && !f.startsOn && !f.endsOn;
  // What they picked, or what fits how the dates changed until they have.
  const [picked, setPicked] = useState<boolean | null>(null);
  const asks = !!toMove(trip, f.startsOn, f.endsOn), moves = asks && (picked ?? movesAtFirst(trip, f.startsOn, f.endsOn));
  const lost = f.startsOn && f.endsOn ? outsideDays(trip.items, f.startsOn, f.endsOn).length : 0;
  return (
    <Sheet title="Change the trip" unsaved={edited || !!photo} onClose={onClose}>
      <Field label="Where you're going" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <PhotoPick picked={photo} at={photoAt} onPick={setPhoto} onMove={setPhotoAt} />
      <ScenePicker value={scene} onChange={setScene} />
      {(photo instanceof Blob || (!photo && trip.photo)) && <p className="hint">With a photo at the top, this is still used for the drawings of places with no pictures.</p>}
      <div className="two"><Field label="First day" type="date" clearable={!trip.startsOn} value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /><Field label="Last day" type="date" clearable={!trip.startsOn} min={f.startsOn} value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></div>
      {clears && <p className="hint">Leave the days empty while you're still choosing dates.</p>}
      {asks && <MovePlan trip={trip} from={f.startsOn} to={f.endsOn} moves={moves} onChange={setPicked} />}
      {!asks && lost > 0 && <p className="note off">{lost === 1 ? "1 thing is" : `${lost} things are`} planned outside these days. {lost === 1 ? "It" : "They"} will go back to Ideas, keeping {lost === 1 ? "its" : "their"} times.</p>}
      <Btn kind="main" onClick={async () => {
        if (photo instanceof Blob && !(await act("POST", `/photo?at=${photoAt}`, photo))) return;
        if (photo === "off" && !(await act("DELETE", "/photo"))) return;
        // Sent, so a second try after a refusal below doesn't send it again.
        setPhoto(null);
        if (await act("PATCH", "", { ...changed(was, body, [["startsOn", "endsOn"]]), ...(moves ? { movePlan: true } : {}) }, "Saved")) onClose();
      }}>Save</Btn>
    </Sheet>
  );
}

function ZoneSheet({ onClose }: { onClose: () => void }) {
  const { trip, act } = useTrip();
  const [f, setF] = useState({ timeZone: trip.timeZone ?? "", timeChanges: trip.timeChanges ?? [] });
  const [was, edited] = useOpened(f);
  return (
    <Sheet title="Time zone" unsaved={edited} onClose={onClose}>
      <ZonePicker value={f.timeZone} changes={f.timeChanges} from={trip.startsOn ?? ""} to={trip.endsOn ?? ""} onChange={(timeZone, timeChanges) => setF({ timeZone, timeChanges })} />
      <Btn kind="main" onClick={async () => { if (await act("PATCH", "", changed(was, f, [["timeZone", "timeChanges"]]), "Saved")) onClose(); }}>Save</Btn>
    </Sheet>
  );
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { trip, say } = useTrip();
  return (
    <Sheet title="Delete this trip" unsaved={false} onClose={onClose}>
      <p>This deletes {trip.title}{trip.people.length > 1 ? ` for all ${trip.people.length} people` : ""}. The places, the plan, the lists and the costs go with it, and it can't be brought back.</p>
      <Btn kind="danger" onClick={async () => { try { await api("DELETE", `/trips/${trip.id}`); go("/"); } catch (e) { say((e as Error).message, true); } }}>Delete this trip</Btn>
      <Btn onClick={onClose}>Keep it</Btn>
    </Sheet>
  );
}
