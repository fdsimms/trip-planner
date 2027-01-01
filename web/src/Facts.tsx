import type { ReactNode } from "react";
import type { Row } from "../../shared/facts.ts";
import { Labeled, Whos } from "./Who.tsx";

// Facts about a place are a label and a value to a line (shared/facts.ts). What isn't known has a line too, and yellow is what they didn't ask for or won't want.

/** `byName` is for a page a planner shows somebody else, where "You" would be the wrong person. */
export const Rows = ({ rows, byName }: { rows: Row[]; byName?: boolean }) => (rows.length ? (
  <dl className="facts">{rows.map((r) => (
    <div key={r.label} className={[r.is === "unknown" && "unknown", r.big && "big"].filter(Boolean).join(" ") || undefined}><dt>{r.who ? <Labeled id={r.who}>{r.label}</Labeled> : r.label}</dt>
      <dd>{r.people ? <Whos ids={r.people} you={byName ? undefined : "You"} /> : r.is === "off" ? <mark>{r.value}</mark> : r.code ? <span className="code">{r.value}</span> : r.value}</dd></div>
  ))}</dl>
) : null);

/** What somebody typed, in their own words. */
export const Notes = ({ notes }: { notes: string[] }) => <>{notes.map((n) => <p key={n} className="pre">{n}</p>)}</>;

/** Rows under a heading. `children` is a button beside it. */
export const FactSet = ({ title, rows, notes = [], byName, children }: { title?: string; rows: Row[]; notes?: string[]; byName?: boolean; children?: ReactNode }) => (
  <section className="factset">{title && <div className="facthead"><h2>{title}</h2>{children}</div>}<Rows rows={rows} byName={byName} /><Notes notes={notes} /></section>
);

/** What they asked for comes first, with how the place does on each. `name` is for a planner who's going through it with somebody. */
export const Asked = ({ rows, name }: { rows: Row[]; name?: string }) => (rows.length ? (
  <section className={`note ${rows.some((r) => r.is === "off") ? "off" : ""}`}><h2>What {name ?? "you"} asked for</h2><Rows rows={rows} /></section>
) : null);
