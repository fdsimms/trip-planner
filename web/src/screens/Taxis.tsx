import { useState } from "react";
import type { LocalTaxi } from "../../../shared/types.ts";
import { changed } from "../../../shared/edits.ts";
import { countriesOn, mayChangeTaxi } from "../../../shared/taxis.ts";
import { CHECKED, openLink, phoneOf } from "../../../shared/rideApps.ts";
import { send, useTrip } from "../ctx.ts";
import { LocalLink } from "../RideSheet.tsx";
import { Btn, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { useOpened } from "../unsaved.ts";
import { Who } from "../Who.tsx";

const ASK = "Hi! How do people get around there? Is there a taxi company or an app you'd use?";

/** What people use to get around there: a list to start with, by country, and what the group adds (the owner's choice, 31 December 2026, over only what the
 *  group adds). The list is `shared/rideApps.ts`. */
export function Taxis() {
  const { trip, me, planner, say } = useTrip();
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const taxis = trip.taxis ?? [], shown = taxis.find((t) => t.id === open), phone = phoneOf(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  const places = countriesOn(trip), known = places.flatMap((p) => (p.there ? [p.there] : [])), unknown = places.filter((p) => !p.there);
  return (
    <>
      <Head title="Taxis and rideshares" back={`#/t/${trip.id}/travel`} />
      <div className="stack narrow">
        {known.map((c) => (
          <section key={c.country} className="stack tight"><h2>In {c.country}</h2>
            <ul className="rows">{c.apps.map((a) => (
              <li key={a.id} className="line"><span className="grow"><b>{a.name}</b>{a.ahead && <span className="soft">Book up to {a.ahead} days ahead</span>}</span><a className="btn small" href={openLink(a, null, phone)} target="_blank" rel="noreferrer">Open {a.name}</a></li>
            ))}</ul>
            {c.missing && <p className="soft">{c.missing} doesn't run in {c.country}.</p>}
          </section>
        ))}
        {known.length > 0 && <div className="soft"><p>These don't pick up everywhere. Look in the app before you count on one.</p><p>Checked {CHECKED}</p></div>}
        {taxis.length > 0 && <section><h2>Added by your group</h2>
          <ul className="rows">{taxis.map((t) => (
            <li key={t.id} className="line"><span className="grow"><b>{t.name}</b>{t.phone && <span className="soft">{t.phone}</span>}{t.note && <span className="soft pre">{t.note}</span>}{t.addedBy && <span className="soft"><Who id={t.addedBy} you="You" /> added it</span>}
              {mayChangeTaxi(t, me.id, planner) && <span className="block"><Btn kind="ghost small" onClick={() => setOpen(t.id)}>Change</Btn></span>}</span><LocalLink taxi={t} kind="small" short /></li>
          ))}</ul>
        </section>}
        {unknown.length > 0 && <p>We don't know which taxis or apps people use {unknown[0].near ? `in ${unknown.map((p) => p.near).filter(Boolean).join(" or ")}` : "there"}. Your host might.</p>}
        <div className="row"><Btn onClick={() => setOpen("new")}><Icon name="plus" size={20} />Add a taxi or an app</Btn>{unknown.length > 0 && !asking && <Btn onClick={() => setAsking(true)}>Ask the host</Btn>}</div>
        {asking && <div className="note"><p className="quote">{ASK}</p><Btn onClick={() => send(ASK, say)}>Copy this message</Btn></div>}
      </div>
      {(shown || open === "new") && <TaxiSheet key={open} taxi={shown} onClose={() => setOpen(null)} />}
    </>
  );
}

function TaxiSheet({ taxi: t, onClose }: { taxi?: LocalTaxi; onClose: () => void }) {
  const { act } = useTrip();
  const [f, setF] = useState({ name: t?.name ?? "", phone: t?.phone ?? "", url: t?.url ?? "", note: t?.note ?? "" });
  const [was, edited] = useOpened(f);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => { if (await act(t ? "PATCH" : "POST", t ? `/taxis/${t.id}` : "/taxis", t ? changed(was, f) : f, t ? "Saved" : "Added")) onClose(); };
  return (
    <Sheet title={t?.name ?? "Add a taxi or an app"} unsaved={edited} onClose={onClose}>
      <Field label="Name" maxLength={40} value={f.name} onChange={set("name")} placeholder="e.g. Cove Taxi" />
      <Field label="Phone number" optional type="tel" maxLength={30} value={f.phone} onChange={set("phone")} placeholder="e.g. 902-555-0142" />
      <Field label="Link" optional inputMode="url" value={f.url} onChange={set("url")} placeholder="e.g. covetaxi.ca" />
      <Field label="Note" optional maxLength={200} value={f.note} onChange={set("note")} placeholder="e.g. Ask the front desk the night before" />
      <Btn kind="main" disabled={!f.name.trim()} onClick={save}>{t ? "Save" : "Add"}</Btn>
      {t && <Remove label="Take it off the list" sure={`Take ${t.name} off the list for everyone? Rides that are planned with it stay on the plan.`} onRemove={async () => { if (await act("DELETE", `/taxis/${t.id}`, undefined, "Taken off")) onClose(); }} />}
    </Sheet>
  );
}
