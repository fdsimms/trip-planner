import { useState, type ReactNode } from "react";
import type { DateAnswer, DateChoice, Person, TripView } from "../../shared/types.ts";
import { monthText, rangeText } from "../../shared/dates.ts";
import { nameOf, names, useTrip } from "./ctx.ts";
import { DateSpan } from "./DateSpan.tsx";
import { Btn, Icon } from "./ui.tsx";

// What people answer with, for yourself or for somebody a planner is asking (screens/Answer.tsx).

/** One pick out of a few, one under the other, with a line of smaller words and how many picked it. */
export function Ballot({ label, options, picked, off, onPick }: { label: string; options: { text: string; more?: ReactNode; /** From 0 to 1. */ fill?: number }[]; picked: number | null; off?: boolean; onPick: (i: number) => unknown }) {
  return (
    <div className="ballot" role="group" aria-label={label}>{options.map((o, i) => (
      <button type="button" key={i} disabled={off} aria-pressed={picked === i} onClick={() => onPick(i)}>{o.fill != null && <i style={{ width: `${o.fill * 100}%` }} />}<span><b>{o.text}</b>{o.more && <small>{o.more}</small>}</span>{picked === i && <Icon name="check" />}</button>
    ))}</div>
  );
}

type Given = { personId: string; by?: string | null };
/** "Nora answered for Walt and Gus.", one for each planner who did. */
export function answeredFor(trip: TripView, given: Given[]): string[] {
  const whom = (by: string) => [...new Set(given.filter((g) => g.by === by).map((g) => g.personId))].map((p) => (p === trip.me ? "you" : nameOf(trip, p)));
  return [...new Set(given.flatMap((g) => g.by ?? []))].map((by) => `${by === trip.me ? "You" : nameOf(trip, by)} answered for ${names(whom(by))}.`);
}
/** The same, a line for each. Nothing when everyone answered for themselves. */
export function AnsweredFor({ given }: { given: Given[] }) {
  const { trip } = useTrip();
  return <>{answeredFor(trip, given).map((line) => <p key={line} className="soft">{line}</p>)}</>;
}
/** What a planner said for you, next to the answers you can still give yourself. */
export function SaidForYou({ by, answer }: { by: string; answer: string }) {
  const { trip } = useTrip();
  return <p className="soft">{nameOf(trip, by)} answered “{answer}” for you.</p>;
}

export const DATE_ANSWERS: [DateAnswer, string][] = [["works", "Works"], ["maybe", "Could make it work"], ["no", "Can't"]];

/** One tap for each set of dates. A tap shows at once, and goes back if it couldn't be saved. */
export function DateCards({ person: p, choices, heading: Month = "h2" }: { person: Person; choices: DateChoice[]; heading?: "h2" | "h3" }) {
  const { me, act } = useTrip();
  const mine = p.id === me.id;
  const [tapped, setTapped] = useState<Record<string, DateAnswer>>({});
  const given = (c: DateChoice) => c.answers.find((a) => a.personId === p.id);
  // Your own, or whatever a planner has put for them.
  const said = (c: DateChoice) => { const a = given(c); return tapped[c.id] ?? (a && !(mine && a.by) ? a.answer : undefined); };
  const left = choices.filter((c) => !said(c));
  const say = async (answers: Record<string, DateAnswer>) => {
    setTapped((t) => ({ ...t, ...answers }));
    if (!(await act("PUT", "/dates/answers", { answers, ...(mine ? {} : { person: p.id }) }))) setTapped((t) => Object.fromEntries(Object.entries(t).filter(([id]) => !(id in answers))));
  };
  const whom = mine ? "me" : p.name;
  return (
    <>
      {[...new Set(choices.map((c) => monthText(c.from)))].map((m) => (
        <section key={m}><Month>{m}</Month>
          <ul className="rows">{choices.filter((c) => monthText(c.from) === m).map((c) => {
            const by = mine && !said(c) ? given(c) : undefined;
            return (
              <li key={c.id} className="when" role="group" aria-label={rangeText(c.from, c.to)}>
                <p><DateSpan span={c} /></p>
                <div className="choice">{DATE_ANSWERS.map(([v, t]) => <button type="button" key={v} className={v} aria-pressed={said(c) === v} onClick={() => say({ [c.id]: v })}>{t}</button>)}</div>
                {by?.by && <SaidForYou by={by.by} answer={DATE_ANSWERS.find(([v]) => v === by.answer)![1]} />}
              </li>
            );
          })}</ul>
        </section>
      ))}
      {left.length > 1 && <Btn onClick={() => say(Object.fromEntries(left.map((c) => [c.id, "works" as const])))}>{left.length === choices.length ? `They all work for ${whom}` : `The other ${left.length} all work for ${whom}`}</Btn>}
    </>
  );
}
