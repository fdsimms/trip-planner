// The planners' own picture at the top of a trip: what's shown on Home, and picking it under Change the trip. It fills the same strip as the
// drawing (the owner's choice, 31 December 2026, over a taller one and a rounded card).
import { useEffect, useState } from "react";
import type { TripView } from "../../shared/types.ts";
import { Banner } from "./art.tsx";
import { shrink } from "./api.ts";
import { useTrip } from "./ctx.ts";
import { photoUrl } from "./screens/Houses.tsx";

const Cut = ({ src, at, alt }: { src: string; at: number; alt: string }) => <img src={src} alt={alt} style={{ objectPosition: `center ${at}%` }} />;

/** The photo if there is one, and the drawing if not, or if the photo can't be read (no signal, and it was never seen on this phone). */
export function TripTop({ trip }: { trip: TripView }) {
  const [missing, setMissing] = useState("");
  const p = trip.photo;
  if (!p || missing === p.id) return <Banner scene={trip.scene} />;
  return <div className="banner photo"><img key={p.id} src={photoUrl(trip.id, p.id)} alt={`A photo for ${trip.title}`} style={{ objectPosition: `center ${p.at}%` }} onError={() => setMissing(p.id)} /></div>;
}

/** What's been done to the photo in the sheet, and not saved yet. A new picture, "off", or nothing. */
export type PickedPhoto = Blob | "off" | null;

export function PhotoPick({ picked, at, onPick, onMove }: { picked: PickedPhoto; at: number; onPick: (p: PickedPhoto) => void; onMove: (at: number) => void }) {
  const { trip, say } = useTrip();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!(picked instanceof Blob)) return setPreview("");
    const url = URL.createObjectURL(picked);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picked]);
  const src = picked === "off" ? "" : preview || (trip.photo ? photoUrl(trip.id, trip.photo.id) : "");
  const choose = async (file: File) => {
    setBusy(true);
    try { onPick(await shrink(file)); } catch (e) { say((e as Error).message, true); }
    setBusy(false);
  };
  return (
    <div className="field" role="group" aria-label="Photo at the top">
      <span className="label">Photo at the top (optional)</span>
      {src && <div className="photopick"><Cut src={src} at={at} alt="The photo as it will be cut" /></div>}
      <div className="row links">
        <label className={`btn small filepick${busy ? " busy" : ""}`}><span>{src ? "Change photo" : "Add a photo"}</span>
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void choose(f); }} />
        </label>
        {src && <button type="button" className="btn small ghost" onClick={() => onPick(trip.photo ? "off" : null)}>Use a drawing instead</button>}
      </div>
      {src && <label className="field"><span className="label">Which part of the photo shows</span>
        <input type="range" min="0" max="100" value={at} aria-valuetext={`${at} out of 100, from the top`} onChange={(e) => onMove(Number(e.target.value))} />
        <span className="ends soft"><span>Top</span><span>Bottom</span></span>
      </label>}
    </div>
  );
}
