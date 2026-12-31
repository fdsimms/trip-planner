import { Who } from "./Who.tsx";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { SentIn } from "../../shared/sent.ts";
import { canKeep, carriedOn, isCarried, isPdf, MAX_TICKET, mayChange, mayOpen, sizeText, ticketsOn } from "../../shared/tickets.ts";
import type { Ticket, TripView } from "../../shared/types.ts";
import { shrink } from "./api.ts";
import { ticketUrl, useSaved } from "./carried.ts";
import { nameOf, names, useTrip } from "./ctx.ts";
import { Btn, Choice, Field, Icon, Remove, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

type On = { itemId: string } | { stayId: string };
function ForLine({ ticket: t }: { ticket: Ticket }) {
  const { trip } = useTrip();
  return !t.personId ? <>For everyone</> : t.personId === trip.me ? <>For you</> : <>For <Who id={t.personId} /></>;
}
/** What it's saved on, for the line that says so. */
const DEVICE = matchMedia("(pointer: coarse)").matches ? "phone" : "computer";

/** The tickets on one thing on the plan or one place. Pressing one opens it. */
export function TicketRows({ on }: { on: On }) {
  const { trip } = useTrip();
  const [open, setOpen] = useState<string | null>(null);
  const all = ticketsOn(trip, on), carried = all.filter((t) => isCarried(t, trip)), saved = useSaved(trip.id, carried);
  if (!all.length) return null;
  return (
    <div className="stack tight">
      <ul className="rows">{all.map((t) => (
        <li key={t.id}><button type="button" className="line" onClick={() => setOpen(t.id)}>
          <span className="dot"><Icon name="file" size={20} /></span>
          <span className="grow"><b>{t.title}</b><span className="soft"><ForLine ticket={t} /></span></span>
          <Icon name="next" />
        </button></li>))}
      </ul>
      {saved && <p className="hint">{carried.length === 1 ? `${all.length === 1 ? "It's" : `${carried[0].title} is`} saved on this ${DEVICE}, so it opens with no signal.` : `${carried.length === all.length ? "They're" : "Yours are"} saved on this ${DEVICE}, so they open with no signal.`}</p>}
      {open && all.some((t) => t.id === open) && <TicketSheet tickets={all} first={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** On Today, under what it's for: straight to the ticket. */
export function OpenTicket({ itemId }: { itemId: string }) {
  const { trip } = useTrip();
  const [open, setOpen] = useState(false);
  const all = carriedOn(trip, { itemId });
  if (!all.length) return null;
  return (
    <div className="under-row">
      <Btn kind="small dark" onClick={() => setOpen(true)}>{all.length === 1 ? "Open your ticket" : "Open your tickets"}</Btn>
      {open && <TicketSheet tickets={all} first={all[0].id} onClose={() => setOpen(false)} />}
    </div>
  );
}

function TicketSheet({ tickets, first, onClose }: { tickets: Ticket[]; first: string; onClose: () => void }) {
  const { trip, me } = useTrip();
  const [id, setId] = useState(first);
  const [changing, setChanging] = useState(false);
  const t = tickets.find((x) => x.id === id) ?? tickets[0];
  if (changing) return <ChangeTicket ticket={t} onClose={() => setChanging(false)} onRemoved={() => (tickets.length > 1 ? setChanging(false) : onClose())} />;
  const on = trip.items.find((i) => i.id === t.itemId)?.title ?? trip.stays.find((s) => s.id === t.stayId)?.title, url = ticketUrl(trip.id, t.id);
  return (
    <Sheet title={t.title} unsaved={false} onClose={onClose}>
      {tickets.length > 1 && <div className="choice wrap" role="group" aria-label="Which one">{tickets.map((x) => <button type="button" key={x.id} aria-pressed={x === t} onClick={() => setId(x.id)}>{x.title}</button>)}</div>}
      <div><p>{on}</p><p className="soft"><ForLine ticket={t} /></p></div>
      <TheFile key={t.id} ticket={t} url={url} />
      <div className="row"><a className="btn" href={url} target="_blank" rel="noreferrer">Open the file</a>{mayChange(t, me) && <Btn onClick={() => setChanging(true)}>Change or remove</Btn>}</div>
    </Sheet>
  );
}

/** The ticket itself, drawn here. */
function TheFile({ ticket: t, url }: { ticket: Ticket; url: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"opening" | "shown" | { problem: string }>("opening");
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    (async () => {
      const res = await fetch(url).catch(() => null);
      if (!res) throw "You need a signal to open this one.";
      if (!res.ok) throw ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "This couldn't be opened. Try again in a minute.";
      if (isPdf(t)) {
        const { drawPdf, MOST_PAGES } = await import("./pdf.ts");
        const pages = await drawPdf(await res.arrayBuffer(), box.current!, t.title, stop.signal);
        setLeft(Math.max(0, pages - MOST_PAGES));
      } else {
        const img = new Image(), src = URL.createObjectURL(await res.blob());
        stop.signal.addEventListener("abort", () => URL.revokeObjectURL(src));
        img.src = src;
        img.alt = t.title;
        await img.decode();
        if (!stop.signal.aborted) box.current!.append(img);
      }
      if (!stop.signal.aborted) setState("shown");
    })().catch((e) => { if (!stop.signal.aborted) setState({ problem: typeof e === "string" ? e : "This can't be shown here. Open the file to see it." }); });
    return () => { stop.abort(); box.current?.replaceChildren(); };
  }, [url]);
  return (
    <div className="stack tight">
      {state === "opening" && <p className="soft" role="status">Opening it</p>}
      {typeof state === "object" && <p className="note off" role="status">{state.problem}</p>}
      <div ref={box} className="the-ticket" />
      {left > 0 && <p className="soft">There {left === 1 ? "is 1 more page" : `are ${left} more pages`}. Open the file to see {left === 1 ? "it" : "them"}.</p>}
    </div>
  );
}

/** Picks a file, and then asks what it is and who it's for. */
export function AddTicket({ on, label, kind = "" }: { on: On; label: string; kind?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { say } = useTrip();
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/") && f.size > MAX_TICKET) return say(`That file is too big. The most is ${sizeText(MAX_TICKET)}.`, true);
    setFile(f);
  };
  return (
    <>
      <Btn kind={kind} onClick={() => input.current!.click()}><Icon name="plus" size={20} />{label}</Btn>
      <input ref={input} type="file" accept="application/pdf,image/*" hidden aria-label={label} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {file && <NewTicket on={on} title={label} file={file} onOther={() => input.current!.click()} onClose={() => setFile(null)} />}
    </>
  );
}

/** Who can open it is said before it's added. */
function whoOpens(trip: TripView, personId: string | null, addedBy: string | null, what: string): string {
  if (!personId) return `Everyone on the trip can open ${what}.`;
  const can = trip.people.filter((p) => mayOpen({ personId, addedBy }, p));
  return `Only ${names([...can.filter((p) => p.id === trip.me).map(() => "you"), ...can.filter((p) => p.id !== trip.me).map((p) => p.name)])} can open ${what}.`;
}
/** "" is everyone, and null is nobody picked yet. */
function ForWhom({ value, addedBy, onChange }: { value: string | null; addedBy: string | null; onChange: (v: string) => void }) {
  const { trip, me } = useTrip();
  return (
    <div className="field" role="group" aria-label="Who's it for?">
      <span className="label">Who's it for?</span>
      <div className="choice wrap">{([["", "Everyone"], [me.id, <Who id={me.id} you="Me" />], ...trip.people.filter((p) => p.id !== me.id).map((p) => [p.id, <Who id={p.id} />])] as [string, ReactNode][]).map(([id, text]) => <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}</div>
      {value !== null && <p className="hint">{whoOpens(trip, value || null, addedBy, "it")}</p>}
    </div>
  );
}

function NewTicket({ on, title: heading, file, onOther, onClose }: { on: On; title: string; file: File; onOther: () => void; onClose: () => void }) {
  const { trip, act, say } = useTrip();
  const [title, setTitle] = useState("");
  // Everyone or one person isn't guessed: a ticket shown to everyone by mistake can't be taken back.
  const [who, setWho] = useState<string | null>(trip.people.length > 1 ? null : "");
  const add = async () => {
    if (who === null) return say("Pick who it's for.", true);
    try {
      // A picture is made smaller, which also drops where it was taken.
      const picture = file.type.startsWith("image/"), form = new FormData();
      form.append("itemId" in on ? "item" : "stay", "itemId" in on ? on.itemId : on.stayId);
      form.append("title", title);
      if (who) form.append("person", who);
      form.append("file", picture ? await shrink(file) : file, picture ? `${file.name.replace(/\.\w+$/, "")}.jpg` : file.name);
      if (await act("POST", "/tickets", form, "Added")) onClose();
    } catch (e) { say((e as Error).message, true); }
  };
  return (
    <Sheet title={heading} unsaved onClose={onClose}>
      <ul className="rows"><li><button type="button" className="line" onClick={onOther}><span className="dot"><Icon name="file" size={20} /></span><span className="grow"><b className="file-name">{file.name}</b><span className="soft">{file.type.startsWith("image/") ? "Picture" : "PDF"}</span><span className="soft">{sizeText(file.size)}</span></span><span className="see">Change</span></button></li></ul>
      <Field label="What is it?" optional maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={"itemId" in on ? "e.g. Seat 12A" : "e.g. Parking pass"} />
      {trip.people.length > 1 && <ForWhom value={who} addedBy={trip.me} onChange={setWho} />}
      <Btn kind="main" onClick={add}>Add</Btn>
    </Sheet>
  );
}

function ChangeTicket({ ticket: t, onClose, onRemoved }: { ticket: Ticket; onClose: () => void; onRemoved: () => void }) {
  const { trip, act } = useTrip();
  const [f, setF] = useState({ title: t.title, who: t.personId ?? "" });
  const [was, edited] = useOpened(f);
  // Somebody who isn't coming anymore stays who it's for until it's given to someone else.
  const gone = trip.off?.find((p) => p.id === f.who);
  const save = async () => {
    const send = { ...(f.title !== was.title ? { title: f.title } : {}), ...(f.who !== was.who ? { person: f.who || null } : {}) };
    if (await act("PATCH", `/tickets/${t.id}`, send, "Saved")) onClose();
  };
  return (
    <Sheet title="Change this" unsaved={edited} onClose={onClose}>
      <Field label="What is it?" optional maxLength={60} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Seat 12A" />
      {gone && <p>It's for {gone.name}, who isn't coming anymore.</p>}
      {trip.people.length > 1 && <ForWhom value={gone ? null : f.who} addedBy={t.addedBy} onChange={(who) => setF({ ...f, who })} />}
      <Btn kind="main" onClick={save}>Save</Btn>
      <Remove label="Remove it" sure={`Remove "${t.title}"? It can't be brought back.`} onRemove={async () => { if (await act("DELETE", `/tickets/${t.id}`, undefined, "Removed")) onRemoved(); }} />
    </Sheet>
  );
}

/** The ones worth keeping before anyone has said. A picture in an email is nearly always a logo. */
export const worthKeeping = (files: SentIn["files"]) => files.filter(isPdf).map((f) => f.id);
/** What came in an email, and which of it stays with what's being added. The rest is deleted with the email. */
export function KeepFiles({ files: sent, kept, onChange, who }: { files: SentIn["files"]; kept: string[]; onChange: (ids: string[]) => void; /** Who it's for: one person, everyone, or whoever can see the place it's going on. */ who: string | null | "place" }) {
  const { trip } = useTrip(), files = sent.filter((f) => canKeep(f.type));
  if (!files.length) return null;
  return (
    <div className="field" role="group" aria-label="Keep these with it?">
      <span className="label">Keep {files.length === 1 ? "this file" : "these files"} with it?</span>
      <ul className="rows">{files.map((f) => { const on = kept.includes(f.id); return <li key={f.id} className="stack tight"><b className="file-name">{f.name}</b><div className="choice" role="group" aria-label={f.name}><button type="button" aria-pressed={on} onClick={() => onChange([...kept.filter((x) => x !== f.id), f.id])}>Keep</button><button type="button" aria-pressed={!on} onClick={() => onChange(kept.filter((x) => x !== f.id))}>Don't keep</button></div></li>; })}</ul>
      <p className="hint">{!kept.length ? `${files.length === 1 ? "It's" : "They're"} deleted with the email.` : who === "place" ? `Everyone who can see the place can open ${kept.length === 1 ? "it" : "them"}.` : whoOpens(trip, who, trip.me, kept.length === 1 ? "it" : "them")}</p>
    </div>
  );
}
