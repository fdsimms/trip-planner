import { useState } from "react";
import { dayText } from "../../shared/dates.ts";
import { useTrip } from "./ctx.ts";
import { Btn, Field, Icon } from "./ui.tsx";

export const taskLink = (ref: string) => `dundundun://task?id=${encodeURIComponent(ref)}`;
const projectLink = (id: string) => `dundundun://project?id=${encodeURIComponent(id)}`;
const SHOWN = 3;

/** On Home, for someone who has connected dundundun or has to-dos of their own. */
export function YourTodos() {
  const { trip, today, act } = useTrip();
  const [all, setAll] = useState(false);
  const [title, setTitle] = useState("");
  const mine = trip.mine;
  if (!mine || (!mine.connected && !mine.todos.length)) return null;
  const open = mine.todos.filter((t) => !t.done);
  const add = async () => { if (title.trim() && (await act("POST", "/todos", { title }))) setTitle(""); };
  return (
    <section className="stack tight" aria-label="Your to-dos">
      <div><h2>Your to-dos</h2><p className="soft">Only you can see these.</p></div>
      <ul className="rows">{(all ? mine.todos : open.slice(0, SHOWN)).map((t) => (
        <li key={t.id} className="line">
          <button type="button" className={`check ${t.done ? "on" : ""}`} role="checkbox" aria-checked={t.done} aria-label={t.title} onClick={() => act("PATCH", `/todos/${t.id}`, { done: !t.done })}>{t.done && <Icon name="check" size={20} />}</button>
          <span className="grow"><b className={t.done ? "done" : ""}>{t.title}</b>{t.due && <span className={!t.done && t.due < today ? "tag no" : "soft"}>Due {dayText(t.due)}</span>}</span>
          {t.ref && <a className="round" href={taskLink(t.ref)} aria-label={`Open ${t.title} in dundundun`}><Icon name="out" size={18} /></a>}
          {!t.ref && all && <button type="button" className="round" aria-label={`Take ${t.title} off your to-dos`} onClick={() => act("DELETE", `/todos/${t.id}`)}><Icon name="close" size={18} /></button>}
        </li>))}</ul>
      {!open.length && !all && <p>Nothing left to do.</p>}
      {mine.todos.length > (all ? 0 : Math.min(open.length, SHOWN)) && <Btn kind="ghost" onClick={() => setAll(!all)}>{all ? "See fewer" : `See all ${mine.todos.length}`}</Btn>}
      <form className="addrow" onSubmit={(e) => { e.preventDefault(); void add(); }}><Field label="Add a to-do" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Buy sunscreen" /><Btn kind="dark" type="submit">Add</Btn></form>
      {mine.project && <a href={projectLink(mine.project)}>Open this trip in dundundun</a>}
    </section>
  );
}

/** In the sheet of something on the plan that's still to book, when it's a task in dundundun. */
export function InDundundun({ itemId }: { itemId: string }) {
  const { trip } = useTrip();
  const ref = trip.mine?.links[`book:${itemId}`];
  if (!ref) return null;
  return <><p>It's on your list in dundundun.</p><a className="btn" href={taskLink(ref)}>Open in dundundun</a></>;
}
