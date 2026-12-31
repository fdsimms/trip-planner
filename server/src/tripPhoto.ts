// The picture at the top of a trip, in place of the drawing. A planner picks it, everyone on the trip sees it, and nobody else does: the page
// somebody sees before they've joined keeps the drawing.
import type { TripPhoto } from "../../shared/types.ts";
import { type DB, newId } from "./db.ts";
import { HttpError } from "./errors.ts";
import { MAX_PHOTO, pictureType } from "./stays.ts";

export const tripPhotoOf = (db: DB, tripId: string): TripPhoto | null =>
  (db.prepare("SELECT id, at FROM trip_photos WHERE trip_id = ?").get(tripId) as TripPhoto | undefined) ?? null;

/** Which part shows, 0 to 100. Nothing said is the middle. */
function partShown(v: unknown): number {
  if (v === undefined) return 50;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < 0 || n > 100) throw new HttpError(400, "Which part shows is a number from 0, the top, to 100, the bottom.");
  return n;
}

/** Takes the place of the one before. It gets a new id, because a phone keeps a picture for good. */
export function setTripPhoto(db: DB, tripId: string, bytes: Buffer, at?: unknown) {
  if (bytes.length > MAX_PHOTO) throw new HttpError(413, "That picture is too big. Try a smaller one.");
  const type = pictureType(bytes);
  if (!type) throw new HttpError(400, "That isn't a picture this app can show. Try a JPEG or PNG.");
  db.prepare("INSERT OR REPLACE INTO trip_photos (trip_id, id, type, bytes, at) VALUES (?, ?, ?, ?, ?)").run(tripId, newId(), type, bytes, partShown(at));
}

export function moveTripPhoto(db: DB, tripId: string, at: unknown) {
  db.prepare("UPDATE trip_photos SET at = ? WHERE trip_id = ?").run(partShown(at), tripId);
}

export function removeTripPhoto(db: DB, tripId: string) {
  db.prepare("DELETE FROM trip_photos WHERE trip_id = ?").run(tripId);
}
