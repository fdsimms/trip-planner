import type { Ticket, TripView } from "./types.ts";

// Tickets and PDFs live on the thing they're for, with a button on Today that opens yours (the owner's choice, 30 December 2026, over that and a page of
// all of them under More).

export const MAX_TICKET = 5_000_000;

/** A ticket for one person is only for them, whoever added it and the planners. The rest are for everyone. The server decides with this. */
export const mayOpen = (t: Pick<Ticket, "personId" | "addedBy">, me: { id: string; planner: boolean }): boolean => me.planner || !t.personId || t.personId === me.id || t.addedBy === me.id;
/** Whoever added it and the planners can change what it's called, whose it is, or take it off. */
export const mayChange = (t: Pick<Ticket, "addedBy">, me: { id: string; planner: boolean }): boolean => me.planner || t.addedBy === me.id;

type Trip = Pick<TripView, "me" | "people" | "tickets">;
/**
 * Whether this phone is where it will be needed: it's theirs or everyone's, or a planner has it for somebody who won't have the app open at the gate, such
 * as a child. These are saved on the phone, and Today's button opens them.
 */
export function isCarried(t: Ticket, trip: Pick<Trip, "me" | "people">): boolean {
  if (!t.personId || t.personId === trip.me) return true;
  const planner = !!trip.people.find((p) => p.id === trip.me)?.planner, whose = trip.people.find((p) => p.id === t.personId);
  return planner && !!whose && (whose.app ?? "yes") !== "yes";
}
/** What's on one thing, your own first, then what you have for somebody else, everyone's, and the rest. */
export function ticketsOn(trip: Trip, on: { itemId: string } | { stayId: string }): Ticket[] {
  const rank = (t: Ticket) => (t.personId === trip.me ? 0 : t.personId && isCarried(t, trip) ? 1 : !t.personId ? 2 : 3);
  return (trip.tickets ?? []).filter((t) => ("itemId" in on ? t.itemId === on.itemId : t.stayId === on.stayId)).map((t, n) => ({ t, n })).sort((a, b) => rank(a.t) - rank(b.t) || a.n - b.n).map(({ t }) => t);
}
/** The ones Today's button opens. */
export const carriedOn = (trip: Trip, on: Parameters<typeof ticketsOn>[1]): Ticket[] => ticketsOn(trip, on).filter((t) => isCarried(t, trip));

/** What came in an email can be a picture that only an iPhone shows, and everyone has to be able to open what's kept. */
export const canKeep = (type: string): boolean => ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(type);
export const isPdf = (t: Pick<Ticket, "type">): boolean => t.type === "application/pdf";
/** "240 KB", or "1.4 MB". */
export const sizeText = (bytes: number): string => (bytes < 999_500 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1).replace(/\.0$/, "")} MB`);
