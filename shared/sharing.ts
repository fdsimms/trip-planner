// Sharing something into a trip from another app on an iPhone (server/src/sharing.ts has the rest).
import type { SentIn } from "./sent.ts";

/** A trip on the card that comes up over the other app, for picking where something goes. */
export interface ShareTrip { id: string; title: string; startsOn: string | null; endsOn: string | null }

/** The one that's picked to start with is first: the next one coming up, or the one they're on. Then those without dates, and the ones that are over come last, newest first. */
export function inOrder<T extends ShareTrip>(trips: T[], today: string): T[] {
  const rank = (t: T) => (!t.startsOn || !t.endsOn ? 1 : t.endsOn >= today ? 0 : 2);
  return [...trips].sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.endsOn!.localeCompare(a.endsOn!) : (a.startsOn ?? "").localeCompare(b.startsOn ?? "")));
}

const only = (text: string) => text.trim().match(/^https?:\/\/\S+$/i)?.[0];
/** The link, when that's all there is. Nothing opens it, so there's nothing to read. */
export const linkAlone = (s: Pick<SentIn, "text" | "files">) => (s.files.length ? undefined : only(s.text));

/** What it's called on the list. A screenshot's own name says nothing. */
export function sharedName(text: string, files: { name: string; type: string }[]): string {
  const paper = files.find((f) => f.type === "application/pdf");
  if (paper) return paper.name;
  if (files.length) return files.length === 1 ? "A picture" : `${files.length} pictures`;
  const link = only(text);
  if (link && URL.canParse(link)) return new URL(link).hostname.replace(/^www\./, "");
  const line = text.trim().split("\n")[0].trim();
  return line.length > 60 ? `${line.slice(0, 60).trimEnd()}...` : line;
}
