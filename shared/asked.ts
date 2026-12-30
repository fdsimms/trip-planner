import type { TripView, UsesApp } from "./types.ts";

/**
 * Who gets asked things, and whose answer counts. A planner can answer for anyone who hasn't (the owner's choice, 30 December 2026, over
 * only for people marked as not using the app). That counts for the group and says who gave it. Someone who uses the app is still asked, and
 * their own answer replaces the planner's, never the other way round.
 */
type Uses = { /** A copy kept on a phone from before doesn't have it. */ app?: UsesApp };

export const usesApp = (p: Uses): boolean => !p.app || p.app === "yes";
/** A child isn't asked anything, and nobody waits for them. */
export const isAsked = (p: Uses): boolean => p.app !== "child";
export const asked = <P extends Uses>(people: P[]): P[] => people.filter(isAsked);
/** Who a cost is split between when nobody has said. A child is only in one that somebody adds them to. */
export const payers = <P extends Uses>(people: P[]): P[] => { const some = asked(people); return some.length ? some : people; };

/** Without what a planner answered for them, which is what still has to be asked of whoever is looking. */
export const theirOwn = <A extends { by?: string | null }>(answers: A[]): A[] => answers.filter((a) => !a.by);

/** The open questions whoever is looking hasn't answered themselves. */
export const myQuestions = (trip: Pick<TripView, "questions" | "people" | "me">): TripView["questions"] =>
  trip.people.some((p) => p.id === trip.me && isAsked(p)) ? trip.questions.filter((q) => q.mine == null && q.settled == null) : [];
