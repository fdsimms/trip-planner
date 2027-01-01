// What people send in by email, and what was read out of it (server/src/inbox.ts). Nothing here is on the trip until
// a planner adds it.
import type { Currency, ItemKind, StayFacts } from "./types.ts";

/** Something for the plan, as it was read. Null and "" mean the email didn't say. */
export interface PlanDraft {
  id: string;
  what: "plan";
  kind: ItemKind;
  title: string;
  day: string | null;
  at: string | null;
  until: string | null;
  place: string;
  note: string;
  url: string;
  confirmation: string;
  /** What was read before there were phone numbers has none. */
  phone?: string;
  /** A flight's own details. What was read before flights had them has none. */
  from?: string;
  to?: string;
  airline?: string;
  flightNumber?: string;
  daysLater?: number | null;
  lastDay?: string | null;
  /** Who it's for, by id. */
  people: string[];
}

/** A place to stay, as it was read. */
export interface StayDraft {
  id: string;
  what: "stay";
  title: string;
  /** An email read before this was asked doesn't have it. */
  kind?: StayFacts["kind"];
  town: string;
  address: string;
  url: string;
  via: string;
  checkIn: string | null;
  checkOut: string | null;
  totalCents: number | null;
  currency: Currency | null;
  confirmation: string;
  phone?: string;
  cancelBy: string | null;
  arriveNote: string;
  doorCode: string;
  /** It's a booking, rather than a listing someone is showing you. */
  booked: boolean;
}

export type Draft = PlanDraft | StayDraft;

export interface SentIn {
  id: string;
  personId: string;
  at: string;
  subject: string;
  text: string;
  /** It came from the share button on an iPhone, and not by email. */
  shared?: boolean;
  files: { id: string; name: string; type: string }[];
  /** Empty when nothing could be read from it. */
  drafts: Draft[];
  /** Still being read. */
  reading: boolean;
}

export const draftLine = (d: Draft) => (d.what === "stay" ? d.title || "A place to stay" : d.title);

/** An email's subject as a heading: without the "Fwd:" and "Re:" that forwarding puts in front. */
export const subjectLine = (subject: string) => subject.replace(/^(\s*(fwd?|re|subject)\s*:)+\s*/i, "").trim() || "No subject";
