import { useEffect, useRef, useState, type ReactNode } from "react";
import { canLookFor, type Found } from "../../shared/places.ts";
import { api } from "./api.ts";
import { useTrip } from "./ctx.ts";
import { Field } from "./ui.tsx";

/**
 * A field for where something is, with places suggested under it while somebody types (the owner's choice, 30 December 2026, over a box for finding a place
 * at the top of the form). Anything can still be typed, or a link pasted, and with no signal nothing is suggested.
 */
export function PlaceField({ day, value, onType, onPick, hint, ...rest }: { label: string; optional?: boolean; placeholder: string; /** The day it's for, to look near where they are then. */ day?: string | null; value: string; onType: (e: { target: { value: string } }) => void; onPick: (f: Found) => void; hint?: ReactNode }) {
  const { trip } = useTrip();
  const [found, setFound] = useState<Found[]>([]);
  const [picked, setPicked] = useState(false);
  // Only what's typed here is looked for, not what was filled in or already saved.
  const [typed, setTyped] = useState<string | null>(null);
  const turn = useRef(0);
  useEffect(() => {
    const mine = ++turn.current;
    if (!trip.findsPlaces || typed === null || !canLookFor(typed)) { setFound([]); return; }
    // Each search is one of a few thousand a day, so it waits until they stop typing.
    const wait = setTimeout(() => {
      api<{ places: Found[] }>("POST", `/trips/${trip.id}/places`, { text: typed, day: day || undefined }, 8000).then((r) => { if (mine === turn.current) setFound(r.places); }, () => { if (mine === turn.current) setFound([]); });
    }, 350);
    return () => clearTimeout(wait);
  }, [typed, day, trip.id, trip.findsPlaces]);
  const pick = (f: Found) => { setTyped(null); setFound([]); setPicked(true); onPick(f); };
  return (
    <div className="stack tight">
      <Field {...rest} value={value} onChange={(e) => { setTyped(e.target.value); setPicked(false); onType(e); }} hint={picked && value ? "Filled in from the search. Change anything that isn't right." : found.length ? undefined : hint} />
      {found.length > 0 && <ul className="rows found" aria-label="Places that match">
        {found.map((f, i) => <li key={i}><button type="button" className="line" onClick={() => pick(f)}><span className="grow"><b>{f.name}</b>{f.address && <span className="soft">{f.address}</span>}</span></button></li>)}
        <li className="credit soft"><span>Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a></span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></li>
      </ul>}
    </div>
  );
}
