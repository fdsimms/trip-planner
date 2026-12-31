import { useId, useRef, useState } from "react";
import { ACTIVITIES, type Activity } from "../../shared/types.ts";
import { ACTIVITY_NAMES, activityOf } from "../../shared/activities.ts";
import { Btn, Icon } from "./ui.tsx";

/** An activity's icon. It follows the name as it's typed, until another one is picked. */
export function ActivityPick({ title, value, onChange }: { title: string; value: Activity | null; onChange: (activity: Activity | null) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const now = activityOf({ title, activity: value });
  const pick = (a: Activity) => {
    // The one its name gives it goes back to following the name.
    onChange(a === activityOf({ title }) ? null : a);
    setOpen(false);
    box.current?.querySelector("button")?.focus();
  };
  return (
    <div className="field" role="group" aria-labelledby={id} ref={box}>
      <span className="label" id={id}>Icon</span>
      <div className="line"><span className="dot do"><Icon name={now} size={20} /></span><span className="grow">{ACTIVITY_NAMES[now]}</span><Btn kind="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>Change</Btn></div>
      {open && <div className="kinds">{ACTIVITIES.map((a) => <button type="button" key={a} aria-pressed={a === now} onClick={() => pick(a)}><Icon name={a} />{ACTIVITY_NAMES[a]}</button>)}</div>}
    </div>
  );
}
