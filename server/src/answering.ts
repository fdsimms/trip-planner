import type { DB } from "./db.ts";
import { HttpError } from "./errors.ts";
import type { Body } from "./check.ts";
import { type Me, type PersonRow, personIn, planning } from "./trips.ts";
import { isAsked } from "../../shared/asked.ts";

/** Whose answer is being saved, and the planner giving it for them. `by` is null when it's their own. */
export interface For { person: PersonRow; by: string | null }

/**
 * Who an answer is for: whoever is asking, unless a planner says `person`. Every answer starts here (shared/asked.ts has the rule), and is
 * saved with `by`. Whoever answers for themselves uses the app, even if they were down as not using it.
 */
export function answeringFor(db: DB, on: Me, b: Body): For {
  if (b.person === undefined || b.person === on.me.id) {
    // Counting them after all would change what everyone pays, and that's for a planner to say.
    if (!isAsked(on.person)) throw new HttpError(409, "You're down as a child on this trip, so there's nothing to answer. A planner can change that.");
    nowUsesApp(db, on);
    return { person: on.person, by: null };
  }
  const person = personIn(planning(on), String(b.person));
  if (!isAsked(person)) throw new HttpError(409, `${person.name} is a child on this trip, so isn't asked anything.`);
  return { person, by: on.me.id };
}

/** For an UPDATE or an ON CONFLICT that found the person's own answer there and left it alone. */
export const theyAnswered = ({ person }: For) => new HttpError(409, `${person.name} already answered that, so only ${person.name} can change it.`);

export function nowUsesApp(db: DB, on: Me) {
  if (on.person.app === "yes") return;
  db.prepare("UPDATE people SET app = 'yes' WHERE id = ?").run(on.me.id);
  on.person.app = "yes";
}
