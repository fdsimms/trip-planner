import { Who } from "../Who.tsx";
import { likelyCurrency, offeredCurrencies, toCents } from "../../../shared/costs.ts";
import { changed } from "../../../shared/edits.ts";
import { useRef, useState, type ReactNode } from "react";
import type { Person, PhotoKind, Room, Stay, StayFacts, TripView } from "../../../shared/types.ts";
import { spotIn, streetViewLink, fromAboveLink } from "../../../shared/maps.ts";
import { api, shrink } from "../api.ts";
import { centsText, send, useTrip } from "../ctx.ts";
import { Btn, Choice, Field, Head, Icon, Nothing, Remove } from "../ui.tsx";
import { useOpened, useUnsaved } from "../unsaved.ts";
import { photoUrl } from "./Houses.tsx";
import { RefundPicker } from "../RefundPicker.tsx";
import { policySite } from "../../../shared/refunds.ts";
import { sleepers } from "../../../shared/rules.ts";
import { roomDoubts } from "../../../shared/parts.ts";
import { PlaceField } from "../PlaceField.tsx";
import { addressOnly } from "../../../shared/places.ts";
import { wantsAt } from "../../../shared/wants.ts";
import { leaveTo } from "../nav.ts";
import { petsWith } from "../../../shared/pets.ts";
import { PetRules, type PetsTyped } from "../PetRules.tsx";
import { NOT_A_WEIGHT, typedWeight } from "../WeightField.tsx";
import { NumberField, useMapNumber } from "../Calling.tsx";

const ASK_HOST = "Hi! Could you tell me roughly where the place is before we book?";
const KIND = [["house", "House"], ["apartment", "Apartment"], ["cabin", "Cabin"], ["hotel", "Hotel"], ["campsite", "Campsite"], ["unknown", "Don't know"]] as const;
const AROUND = [["town", "In a town"], ["edge", "Edge of a town"], ["alone", "On its own"], ["unknown", "Don't know"]] as const;
const CLOSE = [["next", "Next door"], ["near", "In sight"], ["far", "Out of sight"], ["unknown", "Don't know"]] as const;

/** `added` is for coming here from adding it, which is where the rest is filled in. */
export function EditHouse({ id, added }: { id: string; added: boolean }) {
  const { trip, planner } = useTrip();
  if (!planner) return <Nothing title="Only someone planning the trip can change places to stay"><a className="btn" href={`#/t/${trip.id}/houses`}>See the places</a></Nothing>;
  if (id === "new") return <NewHouse />;
  const s = trip.stays.find((x) => x.id === id);
  return s ? <Edit stay={s} added={added} /> : <Nothing title="That place isn't here anymore"><a className="btn" href={`#/t/${trip.id}/houses`}>See the places</a></Nothing>;
}

const AskHost = () => {
  const { say } = useTrip();
  return <div className="note"><p><b>Ask the host before you book</b></p><p>Airbnb gives the exact address only after you book.</p><p className="quote">{ASK_HOST}</p><Btn onClick={() => send(ASK_HOST, say)}>Copy this message</Btn></div>;
};

function NewHouse() {
  const { trip, take, say } = useTrip();
  const [f, setF] = useState<Pick<StayFacts, "title" | "kind" | "via" | "town" | "url" | "booked" | "spot" | "address" | "phone" | "around" | "lat" | "lng">>({ title: "", kind: "unknown", via: "", town: "", url: "", booked: false, spot: "rough", address: "", phone: "", around: "unknown", lat: null, lng: null });
  const map = useMapNumber((next) => setF((now) => ({ ...now, phone: next(now.phone ?? "") })));
  useUnsaved(useOpened(f)[1]);
  const save = async () => {
    try {
      const r = await api<{ made: string; trip: TripView }>("POST", `/trips/${trip.id}/stays`, { ...f, ...(f.spot === "exact" ? {} : { address: "", phone: "", lat: null, lng: null }) });
      take(r.trip);
      leaveTo(`#/t/${trip.id}/edit/${r.made}/new`);
    } catch (e) { say((e as Error).message, true); }
  };
  return (
    <>
      <Head title="Add a place to stay" back={`#/t/${trip.id}/houses`} />
      <div className="stack narrow">
        <Field label="What to call it" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. The yellow house" />
        <Choice label="What kind of place is it?" value={f.kind} options={KIND} onChange={(kind) => setF({ ...f, kind })} />
        <Field label="Town, or nearest town" optional value={f.town} onChange={(e) => setF({ ...f, town: e.target.value })} placeholder="e.g. Gull Cove" />
        <Field label="Link to the listing" optional inputMode="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="e.g. airbnb.ca/rooms/123456" />
        <Field label="Where it's booked or listed" optional value={f.via} onChange={(e) => setF({ ...f, via: e.target.value })} placeholder="e.g. Airbnb" hint="Leave this empty if the link is for Airbnb, Vrbo or Booking.com." />
        <Choice label="Is it booked?" value={f.booked ? "yes" : "no"} options={[["no", "Thinking about it"], ["yes", "Booked"]]} onChange={(v) => setF({ ...f, booked: v === "yes", spot: v === "yes" ? "exact" : f.spot })} />
        <Choice label="Do you know exactly where it is?" value={f.spot} options={[["rough", "Only the rough area"], ["exact", "Yes, exactly"]]} onChange={(spot) => setF({ ...f, spot })} />
        {f.spot === "rough" ? <AskHost /> : <><PlaceField label="Address" optional value={f.address} onType={(e) => setF({ ...f, address: e.target.value, lat: null, lng: null })} onPick={(at) => { setF({ ...f, address: addressOnly(at), lat: at.lat, lng: at.lng, town: f.town || at.town, title: f.title || (at.named ? at.name : "") }); map.ask(at); }} placeholder="e.g. 12 Harbour Road, Gull Cove" />
          {/* Only what the map had. Anything else about the place is on the next page. */}
          {map.from && <NumberField optional value={f.phone ?? ""} from={map.from} onChange={(e) => setF({ ...f, phone: e.target.value })} />}</>}
        <Choice label="What's around it?" value={f.around} options={AROUND} onChange={(around) => setF({ ...f, around })} />
        <Btn kind="main" onClick={save}>Add the place</Btn>
        <p className="soft">Nobody else sees it until you show it to them.</p>
      </div>
    </>
  );
}

type Draft = { some: boolean } & Omit<StayFacts, "totalCents" | "doorSteps" | "nearby" | "partPercent" | "pets" | "petFeeCents" | "petLimit"> & { petsTyped: PetsTyped; percent: string; price: string; door: string; spotText: string; nearby: { what: string; minutes: string; how: "walk" | "drive" }[]; rooms: (Omit<Room, "steps"> & { steps: string })[] };
const num = (s: string) => (s.trim() === "" ? null : Number(s));
const digits = (s: string) => s.replace(/\D/g, "");
const start = (s: Stay): Draft => ({ ...s, petsTyped: { said: {}, fee: centsText(s.petFeeCents ?? null), most: { amount: s.petLimit ? String(s.petLimit.amount) : "", unit: s.petLimit?.unit ?? "lb" } }, percent: s.partPercent?.toString() ?? "", price: centsText(s.totalCents), door: s.doorSteps?.toString() ?? "", spotText: s.lat == null ? "" : `${s.lat}, ${s.lng}`, nearby: s.nearby.map((n) => ({ ...n, minutes: String(n.minutes) })), rooms: s.rooms.map((r) => ({ ...r, steps: r.steps?.toString() ?? "" })), some: s.who.length > 0 });
const spotOf = (f: Draft) => (f.spotText.trim() ? spotIn(f.spotText) : null);
/** Who can be in a room: picked as staying there, and on the trip for one of its nights. */
const staysIn = (f: Draft, people: Person[]) => { const here = sleepers({ ...f, who: f.some ? f.who : [] }, people); return (id: string) => here.some((p) => p.id === id); };
/** What's on the page, as it's saved. */
function asSaved(f: Draft, people: Person[]) {
  const { petsTyped: { said, fee, most }, price, door, spotText: _s, percent, nearby, rooms, some, who, ...rest } = f;
  // A named policy's dates are worked out by the server, from the first night.
  const refund = policySite(f.cancelPolicy) ? { cancelBy: undefined, partBy: undefined } : { partPercent: f.partBy ? num(percent) : null };
  return {
    ...rest, ...refund, pets: said, petFeeCents: fee.trim() ? toCents(fee) : null, petLimit: typedWeight(most) ?? null, lat: spotOf(f)?.lat ?? null, lng: spotOf(f)?.lng ?? null, totalCents: price.trim() ? toCents(price) : null, doorSteps: num(door),
    nearby: nearby.filter((n) => n.what.trim()).map((n) => ({ ...n, minutes: num(n.minutes) ?? 0 })), who: some ? who : [],
    rooms: rooms.map((r) => ({ ...r, steps: num(r.steps), people: r.people.filter(staysIn(f, people)) })),
  };
}
/** What's only right along with the others in its row. */
const TOGETHER = [["lat", "lng"], ["totalCents", "petFeeCents", "currency"], ["cancelPolicy", "cancelBy", "partBy", "partPercent"]] as const;

function Edit({ stay, added }: { stay: Stay; added: boolean }) {
  const { trip, act, say } = useTrip();
  // Someone taken off the trip since isn't picked anymore.
  const [f, setF] = useState(() => ({ ...start(stay), currency: stay.totalCents == null && stay.petFeeCents == null ? likelyCurrency(trip) : stay.currency, who: stay.who.filter((id) => trip.people.some((p) => p.id === id)) }));
  useUnsaved(useOpened(f)[1]);
  const [was] = useOpened(asSaved(f, trip.people));
  const map = useMapNumber((next) => setF((now) => ({ ...now, phone: next(now.phone ?? "") })));
  const staying = staysIn(f, trip.people), here = trip.people.filter((p) => staying(p.id));
  const back = `/t/${trip.id}/house/${stay.id}`;
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const text = (k: keyof Draft, label: string, placeholder: string, area = false) => <Field label={label} optional area={area} value={f[k] as string} onChange={set(k)} placeholder={placeholder} />;
  const room = (i: number, r: Partial<Draft["rooms"][number]>) => setF({ ...f, rooms: f.rooms.map((x, j) => (j === i ? { ...x, ...r } : x)) });
  const near = (i: number, n: Partial<Draft["nearby"][number]>) => setF({ ...f, nearby: f.nearby.map((x, j) => (j === i ? { ...x, ...n } : x)) });
  const spot = spotOf(f), saved = asSaved(f, trip.people);

  /** Saves what was changed on the page. The rooms and what's nearby go with what they were, so the server can keep what somebody else added. */
  const save = async (done?: string) => {
    if (f.price.trim() && toCents(f.price) == null) { say("The price should be a number, like 1200.", true); return false; }
    if (f.petsTyped.fee.trim() && toCents(f.petsTyped.fee) == null) { say("The pet fee should be a number, like 75.", true); return false; }
    if (typedWeight(f.petsTyped.most) === undefined) { say(NOT_A_WEIGHT, true); return false; }
    if (f.spotText.trim() && !spot) { say("Couldn't read that location. Paste the numbers from Google Maps, or the long Google Maps link.", true); return false; }
    if (f.some && !f.who.length) { say("Pick who's staying here, or choose Everyone.", true); return false; }
    return act("PATCH", `/stays/${stay.id}`, { ...changed(was, asSaved(f, trip.people), TOGETHER), was: { rooms: was.rooms, nearby: was.nearby } }, done);
  };
  const pics = (kind: PhotoKind, label: string, roomId?: string) => <Photos stay={stay} kind={kind} roomId={roomId} label={label} />;
  return (
    <>
      <Head title={stay.title} back={`#${back}`} />
      <div className="stack narrow">
        <Part title="What's around it" open>
          <Choice label="Do you know exactly where it is?" value={f.spot} options={[["rough", "Only the rough area"], ["exact", "Yes, exactly"]]} onChange={(v) => setF({ ...f, spot: v })} />
          {f.spot === "rough" ? <AskHost /> : <>
            <PlaceField label="Address" optional day={f.checkIn} value={f.address} onType={set("address")} onPick={(at) => { setF({ ...f, address: addressOnly(at), spotText: `${at.lat}, ${at.lng}`, town: f.town || at.town }); map.ask(at); }} placeholder="e.g. 12 Harbour Road, Gull Cove" />
            {map.from && f.phone === map.from && <p className="hint">The map has its phone number too, {map.from}. It's under Getting in and out.</p>}
            <Field label="Map location" optional value={f.spotText} onChange={set("spotText")} placeholder="e.g. 47.57, -52.68" hint="In Google Maps, press and hold the building, then copy the numbers it shows. This lets everyone see the street and the view from above." />
            {spot && <div className="row"><a className="btn small" href={streetViewLink(spot.lat, spot.lng)} target="_blank" rel="noreferrer">Try the street</a><a className="btn small" href={fromAboveLink(spot.lat, spot.lng)} target="_blank" rel="noreferrer">Try from above</a></div>}
          </>}
          <Choice label="What's around it?" value={f.around} options={AROUND} onChange={(around) => setF({ ...f, around })} />
          <Choice label="Where's the nearest house?" value={f.neighbors} options={CLOSE} onChange={(neighbors) => setF({ ...f, neighbors })} />
          {text("aroundNote", "What else will people notice?", "e.g. There's a gas station across the road", true)}
          <p className="soft">Screenshots from Google Maps work well here.</p>
          {pics("road", "From the road")}{pics("above", "From above")}{pics("listing", "From the listing")}
        </Part>
        <Part title="Who's staying">
          <Choice value={f.some ? "some" : "all"} options={[["all", "Everyone"], ["some", "Some people"]]} onChange={(v) => setF({ ...f, some: v === "some" })} />
          {f.some && <div className="choice wrap" role="group" aria-label="Who's staying here">{trip.people.map((p) => <button type="button" key={p.id} aria-pressed={f.who.includes(p.id)} onClick={() => setF({ ...f, who: f.who.includes(p.id) ? f.who.filter((q) => q !== p.id) : [...f.who, p.id] })}><Who id={p.id} /></button>)}</div>}
        </Part>
        <Part title="Rooms">
          {f.rooms.map((r, i) => (
            <div key={r.id || i} className="card stack">
              <Field label="Room" value={r.name} onChange={(e) => room(i, { name: e.target.value })} placeholder="e.g. the front bedroom" />
              <Field label="Bed" optional value={r.bed} onChange={(e) => room(i, { bed: e.target.value })} placeholder="e.g. one queen" />
              <Field label="Steps up to it" optional inputMode="numeric" value={r.steps} onChange={(e) => room(i, { steps: digits(e.target.value) })} placeholder="e.g. 13" hint="From the front door's floor. 0 if it's on the same floor." />
              <Choice label="Shower" value={r.shower} options={[["own", "Their own"], ["shared", "Shared"], ["unknown", "Don't know"]]} onChange={(shower) => room(i, { shower })} />
              <div className="field" role="group" aria-label="Who sleeps here"><span className="label">Who sleeps here?</span><div className="choice wrap">{trip.people.filter((p) => staying(p.id)).map((p) => <button type="button" key={p.id} aria-pressed={r.people.includes(p.id)} onClick={() => setF({ ...f, rooms: f.rooms.map((x, j) => ({ ...x, people: j === i && !x.people.includes(p.id) ? [...x.people, p.id] : x.people.filter((q) => q !== p.id) })) })}><Who id={p.id} /></button>)}</div></div>
              {trip.people.filter((p) => r.people.includes(p.id)).flatMap((p) => roomDoubts(saved, saved.rooms[i], wantsAt(p.wants, saved, trip.stops), p.name)).map((d) => <p key={d.title} className="note off"><b>{d.title}.</b> {d.text}</p>)}
              <Field label="Note" optional value={r.note} onChange={(e) => room(i, { note: e.target.value })} placeholder="e.g. The window faces the street" />
              {r.id ? pics("room", "Pictures of this room", r.id) : <p className="soft">Save, then add pictures of it.</p>}
              <Btn kind="ghost" onClick={() => setF({ ...f, rooms: f.rooms.filter((_, j) => j !== i) })}>Take this room off</Btn>
            </div>
          ))}
          <Btn onClick={() => setF({ ...f, rooms: [...f.rooms, { id: "", name: "", bed: "", steps: "", shower: "unknown", note: "", people: [] }] })}><Icon name="plus" size={20} />Add a room</Btn>
        </Part>
        <Part title="Stairs and showers">
          <Field label="Steps at the front door" optional inputMode="numeric" value={f.door} onChange={(e) => setF({ ...f, door: digits(e.target.value) })} placeholder="e.g. 4" />
          {text("stairsNote", "Note", "e.g. The railing is on one side only", true)}
          {pics("stairs", "Pictures")}
        </Part>
        <Part title="What's nearby">
          {f.nearby.map((n, i) => (
            <div key={i} className="nearrow"><Field label="What" value={n.what} onChange={(e) => near(i, { what: e.target.value })} placeholder="e.g. Groceries" /><Field label="Minutes" inputMode="numeric" value={n.minutes} onChange={(e) => near(i, { minutes: digits(e.target.value) })} placeholder="e.g. 10" /><Choice value={n.how} options={[["walk", "Walk"], ["drive", "Drive"]]} onChange={(how) => near(i, { how })} /><Btn kind="ghost" aria-label={`Take ${n.what || "this"} off`} onClick={() => setF({ ...f, nearby: f.nearby.filter((_, j) => j !== i) })}><Icon name="trash" size={20} /></Btn></div>
          ))}
          {f.nearby.length < 8 && <Btn onClick={() => setF({ ...f, nearby: [...f.nearby, { what: "", minutes: "", how: "drive" }] })}><Icon name="plus" size={20} />Add a place</Btn>}
          {text("nearbyNote", "Note", "e.g. You'd need the car for everything", true)}
          {pics("nearby", "Pictures")}
        </Part>
        {petsWith(trip.pets, here).length > 0 && <Part title="Pets">
          <PetRules stay={stay} here={here} value={f.petsTyped} currency={f.currency} onChange={(petsTyped) => setF({ ...f, petsTyped })} rules={text("petRules", "Rules", "e.g. One dog, and not left alone", true)} />
        </Part>}
        <Part title="Dates and cost">
          <div className="two"><Field label="First night" optional type="date" value={f.checkIn ?? ""} onChange={set("checkIn")} /><Field label="Day you leave" optional type="date" min={f.checkIn ?? undefined} value={f.checkOut ?? ""} onChange={set("checkOut")} /></div>
          <Field label="Price for the whole place" optional inputMode="decimal" value={f.price} onChange={set("price")} placeholder="e.g. 1200" hint="With cleaning and taxes. It's split evenly between everyone staying here." />
          <Choice label="Currency" value={f.currency} options={offeredCurrencies(trip).map((c) => [c, c] as const)} onChange={(currency) => setF({ ...f, currency })} />
          <RefundPicker value={f} via={f.via} url={f.url} checkIn={f.checkIn} onChange={(v) => setF({ ...f, ...v })} />
          <Field label="When should people answer by?" optional type="date" value={f.answerBy ?? ""} onChange={set("answerBy")} hint="Leave a few days before you'd have to cancel." />
          {text("costNote", "Note", "e.g. Half is due in May", true)}
        </Part>
        <Part title="Getting in and out">
          <p className="soft">Everyone sees this on the place's page, and on Home that day.</p>
          <div className="two"><Field label="Check in from" optional type="time" value={f.checkInFrom ?? ""} onChange={set("checkInFrom")} /><Field label="Check out by" optional type="time" value={f.checkOutBy ?? ""} onChange={set("checkOutBy")} /></div>
          {text("doorCode", "Door or lockbox code", "e.g. 1234")}
          {text("arriveNote", "What people need to know", "e.g. Arrive after 4 PM. The Wi-Fi is Harbor, password whale.", true)}
          <NumberField optional value={f.phone ?? ""} from={map.from} onChange={set("phone")} hint="The hotel's, or the host's." />
          {text("leaveNote", "Before you leave", "e.g. Leave the keys on the kitchen table.", true)}
          {text("confirmation", "Confirmation number", "e.g. AB12CD")}
        </Part>
        <Part title="Name and link">
          <Field label="What to call it" value={f.title} onChange={set("title")} />
          {text("town", "Town, or nearest town", "e.g. Gull Cove")}
          <Choice label="What kind of place is it?" value={f.kind} options={KIND} onChange={(kind) => setF({ ...f, kind })} />
          {text("url", "Link to the listing", "e.g. airbnb.ca/rooms/123456")}
          <Field label="Where it's booked or listed" optional value={f.via} onChange={set("via")} placeholder="e.g. Airbnb" hint="Leave this empty if the link is for Airbnb, Vrbo or Booking.com." />
          <Choice label="Is it booked?" value={f.booked ? "yes" : "no"} options={[["no", "Thinking about it"], ["yes", "Booked"]]} onChange={(v) => setF({ ...f, booked: v === "yes" })} />
          <Choice label="Who can see it?" value={f.shown ? "yes" : "no"} options={[["no", "Only planners"], ["yes", "Everyone"]]} onChange={(v) => setF({ ...f, shown: v === "yes" })} />
          <Remove label="Delete this place" sure={`Delete ${stay.title}, its pictures and everyone's answers?`} onRemove={async () => { if (await act("DELETE", `/stays/${stay.id}`, undefined, "Deleted")) leaveTo(`#/t/${trip.id}/houses`); }} />
        </Part>
        <div className="savebar"><Btn kind="main" onClick={async () => { if (await save("Saved")) leaveTo(f.booked && !f.shown && (added || !was.booked) ? `#${back}/show` : `#${back}`); }}>Save</Btn></div>
      </div>
    </>
  );
}

const Part = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => <details className="part" open={open}><summary><h2>{title}</h2><Icon name="next" /></summary><div className="stack">{children}</div></details>;

/** Pictures save as soon as they're picked, whatever else on the page hasn't been. */
function Photos({ stay, kind, roomId, label }: { stay: Stay; kind: PhotoKind; roomId?: string; label: string }) {
  const { trip, act, take, say } = useTrip();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pics = stay.photos.filter((p) => p.kind === kind && (p.roomId ?? undefined) === roomId);
  const add = async (files: File[]) => {
    setBusy(true);
    try { for (const f of files) take(await api<TripView>("POST", `/trips/${trip.id}/stays/${stay.id}/photos?kind=${kind}${roomId ? `&room=${roomId}` : ""}`, await shrink(f))); } catch (e) { say((e as Error).message, true); }
    setBusy(false);
  };
  return (
    <div className="field"><span className="label">{label}</span><div className="thumbs">
      {pics.map((p) => <div key={p.id}><img src={photoUrl(trip.id, p.id)} alt="" /><button type="button" className="round" aria-label="Take this picture off" onClick={() => act("DELETE", `/photos/${p.id}`)}><Icon name="close" size={18} /></button></div>)}
      <button type="button" className={`addpic ${busy ? "busy" : ""}`} disabled={busy} onClick={() => input.current!.click()} aria-label={`Add a picture: ${label}`}><Icon name="plus" /></button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { const files = [...e.target.files!]; e.target.value = ""; void add(files); }} />
    </div></div>
  );
}
