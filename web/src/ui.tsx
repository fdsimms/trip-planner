import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { inFront } from "./Toasts.tsx";
import { Within, anyUnsaved, useUnsaved } from "./unsaved.ts";

const ICONS = {
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z", days: "M5 6h14v14H5zM5 10h14M9 3v4M15 3v4", houses: "M3 20V11l5-4 5 4v9zM13 20V8l4-3 4 3v12M7 20v-4h2v4", ideas: "M12 20s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.600C20 15.400 12 20 12 20z", more: "M5 7h14M5 12h14M5 17h14", dots: "M5 12h.01M12 12h.01M19 12h.01",
  travel: "M7 8h10a1 1 0 0 1 1 1v10H6V9a1 1 0 0 1 1-1zM9 8V5h6v3M9 19v2M15 19v2",
  pet: "M12 12c-2.5 0-5 3-5 5.2 0 1.7 1.2 2.5 2.5 2.5 1 0 1.5-.4 2.5-.4s1.5.4 2.5.4c1.3 0 2.5-.8 2.5-2.5 0-2.2-2.5-5.2-5-5.2zM5.5 10v1.5M9.5 5.5v2M14.5 5.5v2M18.5 10v1.5",
  person: "M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21c1-5 15-5 16 0",
  share: "M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2",
  call: "M21 16.5v3a1.8 1.8 0 0 1-2 1.8A17.5 17.5 0 0 1 2.7 5a1.8 1.8 0 0 1 1.8-2h3a1.8 1.8 0 0 1 1.8 1.5c.1.9.3 1.7.6 2.5a1.8 1.8 0 0 1-.4 1.9L8.3 10a14 14 0 0 0 5.7 5.7l1.2-1.2a1.8 1.8 0 0 1 1.9-.4c.8.3 1.7.5 2.5.6a1.8 1.8 0 0 1 1.4 1.8z", text: "M21 11.5a8 8 0 0 1-8.5 8H4l1.8-3.3A8 8 0 1 1 21 11.5z",
  file: "M6 3h8l4 4v14H6zM14 3v4h4", plus: "M12 5v14M5 12h14", out: "M7 17 17 7M8 7h9v9", back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", down: "M5 9l7 7 7-7", close: "M6 6l12 12M18 6 6 18", check: "M5 13l5 5 9-11", trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  // What an activity can be (shared/activities.ts).
  hike: "M3 19 9 8l4 7 3-5 5 9z", swim: "M3 13c1.5 0 1.5 1.5 3 1.5S7.5 13 9 13s1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5 1.5-1.5 3-1.5M3 18c1.5 0 1.5 1.5 3 1.5S7.5 18 9 18s1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5 1.5-1.5 3-1.5M12 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", sail: "M4 16h16l-2.5 4h-11zM11 13V3L5 13zM14 13V7l5 6z", bike: "M6 12.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM18 12.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM6 16l3-7h6l3 7M9 9l3 7 3-7M8 6h2M15 9l-1-3h3", snow: "M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5", animals: "M12 11.5c-3 0-6 3.3-6 6 0 1.8 1.4 2.7 3 2.7 1.2 0 1.9-.6 3-.6s1.8.6 3 .6c1.6 0 3-.9 3-2.7 0-2.7-3-6-6-6zM4 9.5v2M9 4v2.5M15 4v2.5M20 9.5v2", sights: "M4 9l8-5 8 5zM6 12v5M10 12v5M14 12v5M18 12v5M4 20h16", show: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z", game: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM5.8 6.2c3.2 3.3 3.2 8.3 0 11.6M18.2 6.2c-3.2 3.3-3.2 8.3 0 11.6", shop: "M5 8h14l1 12H4zM9 11V7a3 3 0 0 1 6 0v4", party: "M4 20h16v-8H4zM4 16c1.3 0 1.3 1 2.7 1s1.3-1 2.6-1 1.4 1 2.7 1 1.3-1 2.7-1 1.3 1 2.6 1 1.4-1 2.7-1M12 12V8M12 5V4", rest: "M12 4a9 9 0 0 1 9 8H3a9 9 0 0 1 9-8zM12 12v8M8 20h8M12 4c-2.5 2-3.5 5-3.5 8M12 4c2.5 2 3.5 5 3.5 8", star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z",
  eat: "M7 4v7a2 2 0 0 0 4 0V4M9 13v7M17 20v-7c-2 0-3-2-3-5s1-4 3-4z", drive: "M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2", flight: "M3 14l18-7-6 13-3-5zM12 15l9-8", train: "M7 4h10a1 1 0 0 1 1 1v11H6V5a1 1 0 0 1 1-1zM6 11h12M9 16l-2 4M15 16l2 4", bus: "M5 5h14v12H5zM5 11h14M8 17v3M16 17v3", boat: "M4 14l8-3 8 3-2 5H6zM7 13V8h10v5M12 8V4", car: "M8 14a4 4 0 1 1 3.500-2H20v3h-2v2h-3v-3h-3.500", taxi: "M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2M10 7V4h4v3", other: "M6 4h9l4 4v12H6zM9 12h7M9 16h5", bed: "M3 19v-9M3 15h18v4M21 15v-2a3 3 0 0 0-3-3H8v5",
} as const;
export type IconName = keyof typeof ICONS;
export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg className="icon" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[name]} /></svg>
);

/** A button that shows it's working and can't be pressed twice meanwhile. */
export function Btn({ onClick, kind = "", children, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & { onClick?: () => unknown; kind?: string }) {
  const [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return (
    <button type="button" {...rest} className={`btn ${kind}${busy ? " busy" : ""}`} aria-busy={busy} disabled={rest.disabled || busy}
      onClick={async () => { const r = onClick?.(); if (r instanceof Promise) { setBusy(true); try { await r; } finally { if (here.current) setBusy(false); } } }}>
      {children}
    </button>
  );
}

export function Field({ label, optional, clearable = optional, hint, area, ...rest }: { label: string; optional?: boolean; /** Whether a date or time that's set can be taken out again. */ clearable?: boolean; hint?: ReactNode; area?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  // A phone's date and time pickers have no way to empty them.
  const clear = clearable && (rest.type === "date" || rest.type === "time") && !!rest.value;
  return (
    <div className="field">
      <div className="labelrow">
        <label htmlFor={id}>{label}{optional && <span className="soft"> (optional)</span>}</label>
        {clear && <button type="button" className="clear" aria-label={`Clear ${label}`} onClick={() => rest.onChange?.({ target: { value: "" } } as never)}>Clear</button>}
      </div>
      {area ? <textarea id={id} rows={3} value={rest.value as string} placeholder={rest.placeholder} maxLength={rest.maxLength} onChange={rest.onChange as never} /> : <input id={id} autoComplete="off" {...rest} />}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

/** One choice out of a few, all in sight. */
export function Choice<T extends string | number | null>({ label, named, value, options, onChange }: { label?: string; /** What it is, for a screen reader, where the page says it already. */ named?: string; value: T | undefined; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="field" role="group" aria-labelledby={label ? id : undefined} aria-label={label ? undefined : named}>
      {label && <span className="label" id={id}>{label}</span>}
      <div className="choice">{options.map(([v, text]) => <button type="button" key={String(v)} aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>)}</div>
    </div>
  );
}

/**
 * A panel over the page. Escape, the back gesture's close request and the X all close it, and ask first when something in it
 * isn't saved: `unsaved` from the form that draws it, and `useUnsaved` in anything it holds.
 */
export function Sheet({ title, unsaved, onClose, children }: { title: string; unsaved: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [asking, setAsking] = useState(false);
  useUnsaved(unsaved, id);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); const gone = inFront(d); return () => { gone(); d.close(); }; }, []);
  const close = () => (anyUnsaved(id) ? setAsking(true) : onClose());
  // Backing out of picking a file is a cancel too, and it comes up from the button for it.
  // Pressing Escape again with nothing in between closes it whatever it's told, so it's opened again.
  const shut = () => { if (anyUnsaved(id)) { ref.current!.showModal(); setAsking(!asking); } else onClose(); };
  return (
    <>
      <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); close(); }} onClose={shut}>
        <header><h2 id={id}>{title}</h2><button type="button" className="round" aria-label="Close" onClick={close}><Icon name="close" /></button></header>
        <Within.Provider value={id}><div className="stack">{children}</div></Within.Provider>
      </dialog>
      {asking && <AskFirst title="Close without saving?" leave="Close without saving" onStay={() => setAsking(false)} onLeave={onClose} />}
    </>
  );
}
/** Before throwing away what somebody typed. Closing this one keeps it. */
export const AskFirst = ({ title, leave, onStay, onLeave }: { title: string; leave: string; onStay: () => void; onLeave: () => void }) => (
  <Sheet title={title} unsaved={false} onClose={onStay}><p>Your changes will be lost.</p><Btn kind="main" onClick={onStay}>Keep editing</Btn><Btn kind="danger" onClick={onLeave}>{leave}</Btn></Sheet>
);

/** A delete that asks once more, in the same place, rather than in a box of its own. */
export function Remove({ label, sure, onRemove }: { label: string; sure: string; onRemove: () => unknown }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Btn kind="ghost" onClick={() => setAsking(true)}>{label}</Btn>;
  return <div className="note off"><p>{sure}</p><div className="row"><Btn kind="danger" onClick={onRemove}>{label}</Btn><Btn onClick={() => setAsking(false)}>Keep it</Btn></div></div>;
}

export const Head = ({ title, sub, back, children }: { title: string; sub?: ReactNode; back?: string; children?: ReactNode }) => (
  <header className="head">
    {back && <a className="round" href={back} data-back aria-label="Back"><Icon name="back" /></a>}
    <div className="grow"><h1>{title}</h1>{sub && <p className="soft">{sub}</p>}</div>
    {children}
  </header>
);
export const Nothing = ({ title, children }: { title: string; children?: ReactNode }) => <div className="nothing"><h2>{title}</h2>{children}</div>;
