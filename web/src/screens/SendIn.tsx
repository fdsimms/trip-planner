import { Who } from "../Who.tsx";
import { useEffect, useState } from "react";
import { APP_NAME } from "../../../shared/app.ts";
import { dayText } from "../../../shared/dates.ts";
import { money } from "../../../shared/parts.ts";
import { draftLine, subjectLine, type SentIn, type StayDraft } from "../../../shared/sent.ts";
import { linkAlone } from "../../../shared/sharing.ts";
import { api } from "../api.ts";
import { appShares } from "../phone.ts";
import { toCents } from "../../../shared/costs.ts";
import { centsText, go, nameOf, send, timeText, useTrip } from "../ctx.ts";
import type { TripView } from "../../../shared/types.ts";
import { Btn, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { useOpened } from "../unsaved.ts";
import { PlaceField } from "../PlaceField.tsx";
import { addressOnly } from "../../../shared/places.ts";
import { KeepFiles, worthKeeping } from "../Tickets.tsx";
import { type FromEmail, ItemForm } from "./Days.tsx";
import { KindOfPlace } from "../PlaceQuestions.tsx";
import { iconOf } from "../../../shared/activities.ts";
import { NumberField, useMapNumber } from "../Calling.tsx";

/** Under More: your own address to forward things to, and what's waiting to be added. */
export function SendIn() {
  const { trip, planner, say } = useTrip();
  const [address, setAddress] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<FromEmail | null>(null);
  const [stay, setStay] = useState<{ sent: SentIn; start: StayDraft } | null>(null);
  useEffect(() => { api<{ address: string | null }>("GET", `/trips/${trip.id}/inbox`).then((r) => setAddress(r.address), (e: Error) => setError(e.message)); }, [trip.id]);
  const waiting = trip.sent ?? [];
  return (
    <>
      <Head title="Send things in" back={`#/t/${trip.id}/more`} />
      <div className="stack narrow">
        {trip.sendsIn && appShares && <section className="stack tight">
          <h2>From another app</h2>
          <ol className="plain"><li>Open the picture or PDF. For an email, take a screenshot of it.</li><li>Tap Share.</li><li>Pick {APP_NAME}.</li></ol>
          <p className="soft">If you don't see {APP_NAME}, tap More at the end of the row of apps.</p>
        </section>}
        {trip.sendsIn && <section className="stack tight">
          {appShares && <h2>By email</h2>}
          <p>Forward booking emails, screenshots or PDFs to the address below.{planner ? " They'll show up here for you to add to the trip." : " Someone planning the trip will check them and add them."}</p>
          {address ? <>
            <p className="address">{address}</p>
            <a className="btn main" href={`/api/trips/${trip.id}/inbox.vcf`} download={`${APP_NAME}.vcf`}>Save it to your contacts</a>
            <Btn onClick={() => send(address, say)}>Copy the address</Btn>
            <p className="soft">Only you have this address, so don't pass it on. You can send from any of your email accounts.</p>
          </> : <p className="soft">{error || "Getting your address"}</p>}
        </section>}
        {waiting.length > 0 && <section><h2>Waiting to be added</h2><ul className="stack tight">{waiting.map((s) => <Sent key={s.id} sent={s} add={setAdding} place={(start) => setStay({ sent: s, start })} />)}</ul></section>}
      </div>
      {adding && <ItemForm from={adding} day={adding.start?.day && trip.startsOn && trip.endsOn && adding.start.day >= trip.startsOn && adding.start.day <= trip.endsOn ? adding.start.day : null} onClose={() => setAdding(null)} />}
      {stay && <AddStay sent={stay.sent} start={stay.start} onClose={() => setStay(null)} />}
    </>
  );
}

/** One email, with each thing read from it. */
function Sent({ sent, add, place }: { sent: SentIn; add: (from: FromEmail) => void; place: (d: StayDraft) => void }) {
  const { trip, me, planner, act } = useTrip();
  const by = nameOf(trip, sent.personId), link = linkAlone(sent);
  const drop = (draft?: string) => act("DELETE", `/sent/${sent.id}${draft ? `?draft=${draft}` : ""}`, undefined, "Removed");
  // With one thing read from it, not adding that is removing the whole email, so there's one button for both.
  const only = planner && sent.drafts.length === 1;
  const remove = (label: string) => <Remove label={label} sure="Remove this and what was sent with it? It can't be brought back." onRemove={() => drop()} />;
  return (
    <li className="sent">
      <div><b>{subjectLine(sent.subject)}</b><p className="soft">{sent.shared ? "Shared by" : "From"} <Who id={sent.personId} you="you" /></p></div>
      {sent.reading && <p className="soft">Being read. Look again in a minute.</p>}
      {!sent.reading && !sent.drafts.length && <div className="stack tight">
        <p>{link ? "Only a link was sent." : "This couldn't be read."}</p>
        {planner && <Btn onClick={() => add({ id: sent.id, by, files: sent.files, link })}>Add it to the plan yourself</Btn>}
      </div>}
      {sent.drafts.map((d) => <div key={d.id}>
        <div className="line">
          <span className={`dot ${d.what === "plan" ? d.kind : "sleep"}`}><Icon name={d.what === "plan" ? iconOf(d) : "bed"} size={20} /></span>
          <span className="grow"><b>{draftLine(d)}</b>
            {d.what === "plan" ? d.day && <span className="soft block">{dayText(d.day)}</span>
              : <>{d.checkIn && <span className="soft block">{d.checkOut ? `${dayText(d.checkIn)} to ${dayText(d.checkOut)}` : dayText(d.checkIn)}</span>}{d.totalCents != null && <span className="soft block">{money(d.totalCents, d.currency ?? "CAD")}</span>}</>}
          </span>
          {d.what === "plan" && d.at && <time>{timeText(d.at)}</time>}
        </div>
        {planner && <div className="row sent-acts"><Btn kind="small dark" onClick={() => (d.what === "plan" ? add({ id: sent.id, by, files: sent.files, start: d }) : place(d))}>Check and add</Btn>{only ? remove("Don't add") : <Btn kind="small ghost" onClick={() => drop(d.id)}>Don't add</Btn>}</div>}
      </div>)}
      <div className="sent-foot">
        <details>
          <summary>See what was sent</summary>
          <p className="pre">{sent.text.split(/(https?:\/\/[^\s<>]+)/).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noreferrer">{t}</a> : t))}</p>
          {sent.files.map((f) => <p key={f.id}><a href={`/api/trips/${trip.id}/sent-files/${f.id}`} target="_blank" rel="noreferrer">{f.name}</a></p>)}
        </details>
        {!only && remove(sent.drafts.length > 1 ? "Remove all" : "Remove")}
      </div>
    </li>
  );
}

/** A place read from an email: a new one, or the details of one that's already on the trip. */
function AddStay({ sent, start, onClose }: { sent: SentIn; start: StayDraft; onClose: () => void }) {
  const { trip, take, say, act } = useTrip();
  const [which, setWhich] = useState("");
  const [f, setF] = useState({ kind: start.kind ?? "unknown", title: start.title, checkIn: start.checkIn ?? "", checkOut: start.checkOut ?? "", total: centsText(start.totalCents), confirmation: start.confirmation, phone: start.phone ?? "", address: start.address, town: start.town, lat: null as number | null, lng: null as number | null });
  const map = useMapNumber((next) => setF((now) => ({ ...now, phone: next(now.phone) })));
  const [keep, setKeep] = useState(() => worthKeeping(sent.files));
  const [, edited] = useOpened({ f, which, keep });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const total = f.total.trim() ? toCents(f.total) : null;
    if (f.total.trim() && total == null) return say("Type the price as a number, such as 1200.50.", true);
    // Only what was read or typed is sent, so nothing already known about the place is wiped.
    const facts = Object.fromEntries(Object.entries({
      title: which ? "" : f.title, kind: f.kind === "unknown" || (which && trip.stays.find((x) => x.id === which)?.kind !== "unknown") ? "" : f.kind, checkIn: f.checkIn, checkOut: f.checkOut, totalCents: total, currency: total == null ? "" : start.currency, confirmation: f.confirmation, phone: f.phone, address: f.address,
      town: f.town, lat: f.lat, lng: f.lng, ...(f.lat == null ? {} : { spot: "exact" }), url: start.url, via: start.via, cancelBy: start.cancelBy, arriveNote: start.arriveNote, doorCode: start.doorCode, booked: start.booked || "",
    }).filter(([, v]) => v !== "" && v != null));
    const body = { ...facts, sent: { id: sent.id, draft: start.id, keep } };
    if (which) {
      if (!(await act("PATCH", `/stays/${which}`, body, "Saved"))) return;
      onClose();
      const s = trip.stays.find((x) => x.id === which);
      if (start.booked && s && !s.booked && !s.shown) go(`/t/${trip.id}/house/${which}/show`);
      return;
    }
    try {
      const r = await api<{ made: string; trip: TripView }>("POST", `/trips/${trip.id}/stays`, body);
      take(r.trip);
      say(start.booked ? "Added" : "Added. Only planners see it until you show it.");
      go(`/t/${trip.id}/house/${r.made}${start.booked ? "/show" : ""}`);
    } catch (e) { say((e as Error).message, true); }
  };
  return (
    <Sheet title="Check the place" unsaved={edited} onClose={onClose}>
      {trip.stays.length > 0 && <label className="field"><span className="label">Which place is it?</span><select value={which} onChange={(e) => setWhich(e.target.value)}><option value="">A new one</option>{trip.stays.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
      {!which && <KindOfPlace value={f.kind} onChange={(kind) => setF({ ...f, kind })} />}
      {!which && <Field label="Name" value={f.title} onChange={set("title")} placeholder="e.g. The red cottage" />}
      <div className="two"><Field label="First night" optional type="date" value={f.checkIn} onChange={set("checkIn")} /><Field label="Day you leave" optional type="date" value={f.checkOut} onChange={set("checkOut")} /></div>
      <Field label={start.currency ? `Price (${start.currency})` : "Price"} optional inputMode="decimal" value={f.total} onChange={set("total")} placeholder="e.g. 1200" />
      <Field label="Confirmation number" optional value={f.confirmation} onChange={set("confirmation")} placeholder="e.g. AB12CD" />
      <PlaceField label="Address" optional day={f.checkIn} value={f.address} onType={(e) => setF({ ...f, address: e.target.value, lat: null, lng: null })} onPick={(at) => { setF({ ...f, address: addressOnly(at), town: f.town || at.town, lat: at.lat, lng: at.lng }); map.ask(at); }} placeholder="e.g. 5 Main Street, Gull Cove" />
      <NumberField optional value={f.phone} from={map.from} onChange={set("phone")} />
      <KeepFiles files={sent.files} kept={keep} onChange={setKeep} who="place" />
      <Btn kind="main" onClick={save}>{which ? "Save to this place" : "Add the place"}</Btn>
    </Sheet>
  );
}
