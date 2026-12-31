import { useState, type ReactNode } from "react";
import type { Photo, PhotoKind, Stay } from "../../shared/types.ts";
import { useTrip } from "./ctx.ts";

const LABELS: Record<PhotoKind, string> = { road: "From the road", above: "From above", listing: "Listing photo", room: "The room", stairs: "The stairs", nearby: "Nearby" };
/** The pictures of a place that somebody is shown: of the bedrooms, only theirs. */
export const picturesOf = (stay: Stay, kinds: readonly PhotoKind[], roomId?: string): Photo[] => kinds.flatMap((k) => stay.photos.filter((p) => p.kind === k && (k !== "room" || p.roomId === roomId)));

/** One at a time, with a button for each. `children` is what's there instead while there are none. */
export function Pictures({ stay, pics, children }: { stay: Stay; pics: Photo[]; children?: ReactNode }) {
  const { trip } = useTrip();
  const [at, setAt] = useState(0);
  const now = pics[Math.min(at, pics.length - 1)];
  if (!now) return <>{children}</>;
  const count = (k: PhotoKind) => pics.filter((p) => p.kind === k).length;
  return (
    <figure className="frame">
      <img key={now.id} src={photoUrl(trip.id, now.id)} alt={`${stay.title}: ${LABELS[now.kind].toLowerCase()}`} />
      {pics.length > 1 && <div className="choice views">{pics.map((p, i) => <button type="button" key={p.id} aria-pressed={p === now} onClick={() => setAt(i)}>{LABELS[p.kind]}{count(p.kind) > 1 ? ` ${pics.slice(0, i + 1).filter((x) => x.kind === p.kind).length}` : ""}</button>)}</div>}
    </figure>
  );
}
export const photoUrl = (trip: string, id: string) => `/api/trips/${trip}/photos/${id}`;
