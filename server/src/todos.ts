import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { type Body, day, text, yes } from "./check.ts";
import { type Me, tripView } from "./trips.ts";
import type { Mine, Todo } from "../../shared/types.ts";
import { doneOrGone, tripTasks, type TripTask } from "../../shared/tasks.ts";

// Your own to-dos on a trip, and what a connected to-do app (dundundun) reads and writes. Everything here is the asker's own:
// every query is by their person id, so a planner gets nobody else's.
//
// The app on the phone does the merging. It reads everything (`connectedTrip`), works out what changed on each side, and writes
// the result back (`saveConnected`) with the `rev` it read, so a change made here in between isn't written over.

const MAX = 300;

export function mineOf(db: DB, personId: string): Mine {
  const todos = (db.prepare("SELECT id, ref, title, due, done FROM todos WHERE person_id = ? ORDER BY done, due IS NULL, due, rowid").all(personId) as unknown as (Omit<Todo, "done"> & { done: number })[]).map((t) => ({ ...t, done: !!t.done }));
  const links = db.prepare("SELECT key, ref FROM task_links WHERE person_id = ?").all(personId) as { key: string; ref: string }[];
  const p = db.prepare("SELECT todo_rev, todo_project FROM people WHERE id = ?").get(personId) as { todo_rev: number; todo_project: string | null };
  return { todos, connected: !!p.todo_project, project: p.todo_project, links: Object.fromEntries(links.map((l) => [l.key, l.ref])) };
}

const bump = (db: DB, personId: string) => db.prepare("UPDATE people SET todo_rev = todo_rev + 1 WHERE id = ?").run(personId);
const count = (db: DB, personId: string) => (db.prepare("SELECT COUNT(*) AS n FROM todos WHERE person_id = ?").get(personId) as { n: number }).n;
const TOO_MANY = `You can have up to ${MAX} to-dos on a trip. Take some off first.`;

export function addTodo(db: DB, on: Me, b: Body): string {
  const title = text(b.title, "The to-do", 200, true);
  if (count(db, on.me.id) >= MAX) throw new HttpError(400, TOO_MANY);
  const id = newId();
  tx(db, () => {
    db.prepare("INSERT INTO todos (id, person_id, title, due) VALUES (?, ?, ?, ?)").run(id, on.me.id, title, day(b.due, "The day"));
    bump(db, on.me.id);
  });
  return id;
}
const own = (db: DB, on: Me, id: string) => {
  if (!db.prepare("SELECT 1 FROM todos WHERE id = ? AND person_id = ?").get(id, on.me.id)) throw new HttpError(404, "That to-do isn't here anymore.");
};
export function checkTodo(db: DB, on: Me, id: string, b: Body) {
  own(db, on, id);
  tx(db, () => {
    db.prepare("UPDATE todos SET done = ? WHERE id = ?").run(yes(b.done) ? 1 : 0, id);
    bump(db, on.me.id);
  });
}
export function removeTodo(db: DB, on: Me, id: string) {
  own(db, on, id);
  tx(db, () => {
    db.prepare("DELETE FROM todos WHERE id = ?").run(id);
    bump(db, on.me.id);
  });
}

export interface ConnectedTrip {
  id: string;
  title: string;
  startsOn: string | null;
  endsOn: string | null;
  rev: number;
  todos: Todo[];
  tasks: TripTask[];
  /** What became of each key the app asked about that isn't in `tasks`. */
  settled: Record<string, "done" | "gone">;
}
export function connectedTrip(db: DB, on: Me, b: Body, today: string): ConnectedTrip {
  const view = tripView(db, on);
  const tasks = tripTasks(view, today);
  const open = new Set(tasks.map((t) => t.key));
  const asked = Array.isArray(b.keys) ? b.keys.filter((k): k is string => typeof k === "string").slice(0, 1000) : [];
  const { rev } = db.prepare("SELECT todo_rev AS rev FROM people WHERE id = ?").get(on.me.id) as { rev: number };
  return {
    id: view.id, title: view.title, startsOn: view.startsOn, endsOn: view.endsOn, rev, todos: mineOf(db, on.me.id).todos, tasks,
    settled: Object.fromEntries(asked.filter((k) => !open.has(k)).map((k) => [k, doneOrGone(view, k)])),
  };
}

const list = (v: unknown, max: number): Body[] => {
  if (!Array.isArray(v) || v.length > max || v.some((x) => !x || typeof x !== "object")) throw new HttpError(400, "Couldn't read that.");
  return v as Body[];
};
const ref = (v: unknown) => text(v, "The task", 100, true);

/**
 * What the app worked out: the whole list of to-dos as it should be now, where it keeps the trip and each task, and the bookings
 * and jobs that were checked off (or opened again) there.
 */
export function saveConnected(db: DB, on: Me, b: Body) {
  const project = ref(b.project);
  const todos = list(b.todos, MAX).map((t) => ({
    id: typeof t.id === "string" ? t.id : null, ref: ref(t.ref), title: text(t.title, "The to-do", 200, true), due: day(t.due, "The day"), done: yes(t.done),
  }));
  const links = list(b.links, 1000).map((l) => ({ key: ref(l.key), ref: ref(l.ref) }));
  const booked = list(b.booked ?? [], 500).map((x) => ({ key: ref(x.key), done: yes(x.done) }));
  tx(db, () => {
    const p = db.prepare("SELECT todo_rev AS rev FROM people WHERE id = ?").get(on.me.id) as { rev: number };
    if (b.rev !== p.rev) throw new HttpError(409, "Your to-dos changed while they were being sent. Send them again.");
    const had = new Set((db.prepare("SELECT id FROM todos WHERE person_id = ?").all(on.me.id) as { id: string }[]).map((t) => t.id));
    db.prepare("DELETE FROM todos WHERE person_id = ?").run(on.me.id);
    const add = db.prepare("INSERT INTO todos (id, person_id, ref, title, due, done) VALUES (?, ?, ?, ?, ?, ?)");
    for (const t of todos) add.run(t.id && had.delete(t.id) ? t.id : newId(), on.me.id, t.ref, t.title, t.due, t.done ? 1 : 0);
    db.prepare("DELETE FROM task_links WHERE person_id = ?").run(on.me.id);
    const link = db.prepare("INSERT OR REPLACE INTO task_links (person_id, key, ref) VALUES (?, ?, ?)");
    for (const l of links) link.run(on.me.id, l.key, l.ref);
    for (const x of booked) {
      const [kind, id] = x.key.split(":");
      if (kind === "job") { db.prepare("UPDATE jobs SET done = ? WHERE id = ? AND trip_id = ? AND who = ?").run(x.done ? 1 : 0, id, on.trip.id, on.me.id); continue; }
      // A booking is a planner's to check off, or whoever's booking it. Someone who's neither anymore changes nothing.
      if (kind !== "book" || (!on.me.planner && !db.prepare("SELECT 1 FROM items WHERE id = ? AND booker = ?").get(id, on.me.id))) continue;
      db.prepare("UPDATE items SET book = ?, book_by = CASE WHEN ? THEN NULL ELSE book_by END, booker = CASE WHEN ? THEN NULL ELSE booker END, cant = NULL WHERE id = ? AND trip_id = ?").run(x.done ? 0 : 1, x.done ? 1 : 0, x.done ? 1 : 0, id, on.trip.id);
    }
    db.prepare("UPDATE people SET todo_project = ?, todo_rev = todo_rev + 1 WHERE id = ?").run(project, on.me.id);
  });
}

/** The connection was taken away: the to-dos stay, and nothing points into the other app anymore. */
export function forgetConnected(db: DB, personId: string) {
  tx(db, () => {
    db.prepare("UPDATE todos SET ref = NULL WHERE person_id = ?").run(personId);
    db.prepare("DELETE FROM task_links WHERE person_id = ?").run(personId);
    db.prepare("UPDATE people SET todo_project = NULL, todo_rev = todo_rev + 1 WHERE id = ?").run(personId);
  });
}
