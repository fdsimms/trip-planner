import { useState } from "react";
import { priceStarts } from "../../../shared/countries.ts";
import { toCents } from "../../../shared/costs.ts";
import { addressOnly, type Found } from "../../../shared/places.ts";
import type { Currency, StayFacts, TripView } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { NumberField, useMapNumber } from "../Calling.tsx";
import { useTrip } from "../ctx.ts";
import { AROUND, AskHost, KindOfPlace } from "../PlaceQuestions.tsx";
import { leaveTo } from "../nav.ts";
import { PlaceField } from "../PlaceField.tsx";
import { PriceFields } from "../PriceFields.tsx";
import { RefundPicker } from "../RefundPicker.tsx";
import { TooMuch } from "../Spending.tsx";
import { Btn, Choice, Field, Head } from "../ui.tsx";
import { useOpened, useUnsaved } from "../unsaved.ts";

type Typed = Pick<StayFacts, "title" | "kind" | "via" | "town" | "url" | "spot" | "address" | "phone" | "around" | "lat" | "lng" | "cancelPolicy" | "cancelBy" | "confirmation"> & {
  /** Null while nobody has picked: a hotel is mostly added once it's booked, and shown to everyone. */
  booked: boolean | null; shown: boolean | null; checkIn: string; checkOut: string; price: string; currency: Currency | null; country?: string; /** The town that came from the map, which goes when another place is picked. */ mapTown: string | null;
};
const EMPTY: Typed = { title: "", kind: "unknown", via: "", town: "", url: "", booked: null, shown: null, spot: "rough", address: "", phone: "", around: "unknown", lat: null, lng: null, cancelPolicy: "", cancelBy: null, confirmation: "", checkIn: "", checkOut: "", price: "", currency: null, mapTown: null };

/**
 * Adding a place. The kind comes first, because a hotel is only asked about what matters for one, all of it here (the owner's choice, 31 December 2026, over a page
 * before this one that asks if it's a hotel). Everything else has a few questions, and the rest on the next page. What's typed is kept when they change the kind.
 */
export function NewPlace() {
  const { trip, take, say } = useTrip();
  const [f, setF] = useState(EMPTY);
  const map = useMapNumber((next) => setF((now) => ({ ...now, phone: next(now.phone ?? "") })));
  useUnsaved(useOpened(f)[1]);
  const hotel = f.kind === "hotel", booked = f.booked ?? hotel, spot = f.spot;
  const starts = priceStarts(trip, { country: f.country, checkIn: f.checkIn || null, what: "hotel" });
  const set = (k: keyof Typed) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const typedAddress = (address: string) => setF({ ...f, address, lat: null, lng: null, country: undefined, mapTown: null });
  const found = (at: Found, name: boolean) => {
    setF({ ...f, title: name || !f.title ? (at.named ? at.name : f.title) : f.title, address: addressOnly(at), lat: at.lat, lng: at.lng, town: f.town && f.town !== f.mapTown ? f.town : at.town, country: at.country, mapTown: at.town });
    map.ask(at);
  };
  const save = async () => {
    const cents = f.price.trim() ? toCents(f.price) : null;
    if (f.price.trim() && cents == null) return say("The price should be a number, like 540.", true);
    const where = hotel || spot === "exact" ? { address: f.address, phone: f.phone, lat: f.lat, lng: f.lng } : { address: "", phone: "", lat: null, lng: null };
    // What was typed before they changed the kind goes too, since the next page has a place for all of it.
    const body = {
      title: f.title, kind: f.kind, via: f.via, town: f.town, url: f.url, booked, around: f.around, ...where, spot: hotel ? (f.address ? "exact" : "rough") : spot, checkIn: f.checkIn || null, checkOut: f.checkOut || null, confirmation: f.confirmation,
      cancelPolicy: f.cancelPolicy, cancelBy: f.cancelBy, ...(cents == null ? {} : { totalCents: cents, currency: f.currency ?? starts.currency }), ...(hotel ? { shown: f.shown ?? true } : {}),
    };
    try {
      const r = await api<{ made: string; trip: TripView }>("POST", `/trips/${trip.id}/stays`, body);
      take(r.trip);
      if (hotel) say("Added");
      leaveTo(hotel ? `#/t/${trip.id}/house/${r.made}` : `#/t/${trip.id}/edit/${r.made}/new`);
    } catch (e) { say((e as Error).message, true); }
  };
  const isBooked = <Choice label="Is it booked?" value={booked ? "yes" : "no"} options={[["no", "Thinking about it"], ["yes", "Booked"]]} onChange={(v) => setF({ ...f, booked: v === "yes", spot: v === "yes" ? "exact" : f.spot })} />;
  // Only what the map had. Anything else about the place is on its page.
  const phone = map.from && <NumberField optional value={f.phone ?? ""} from={map.from} onChange={set("phone")} />;
  return (
    <>
      <Head title="Add a place to stay" back={`#/t/${trip.id}/houses`} />
      <div className="stack narrow">
        <KindOfPlace value={f.kind} onChange={(kind) => setF({ ...f, kind, spot: hotel && f.address ? "exact" : f.spot })} />
        {hotel ? <>
          <PlaceField fills label="Name of the hotel" day={f.checkIn || null} value={f.title} onType={set("title")} onPick={(at) => found(at, true)} placeholder="e.g. Hotel Ribeira" />
          <PlaceField label="Address" optional day={f.checkIn || null} value={f.address} onType={(e) => typedAddress(e.target.value)} onPick={(at) => found(at, false)} placeholder="e.g. 12 Rua da Praia, Porto" hint={f.mapTown != null ? "This came from the map when you picked the hotel." : undefined} />
          {phone}
          {isBooked}
          <div className="two"><Field label="First night" optional type="date" value={f.checkIn} onChange={set("checkIn")} /><Field label="Day you leave" optional type="date" min={f.checkIn || undefined} value={f.checkOut} onChange={set("checkOut")} /></div>
          <PriceFields hotel price={f.price} onPrice={(price) => setF({ ...f, price })} currency={f.currency} starts={starts} onCurrency={(currency) => setF({ ...f, currency })} />
          <TooMuch stay={{ who: [], checkIn: f.checkIn || null, checkOut: f.checkOut || null, town: f.town, totalCents: toCents(f.price), currency: f.currency ?? starts.currency }} can="add" />
          <RefundPicker brief hotel value={{ cancelPolicy: f.cancelPolicy, cancelBy: f.cancelBy, partBy: null, percent: "" }} via={f.via} url={f.url} checkIn={f.checkIn || null} onChange={({ cancelPolicy = f.cancelPolicy, cancelBy = f.cancelBy }) => setF({ ...f, cancelPolicy, cancelBy })} />
          {booked && <Field label="Confirmation number" optional value={f.confirmation} onChange={set("confirmation")} placeholder="e.g. AB12CD" />}
          <Choice label="Who can see it?" value={(f.shown ?? true) ? "yes" : "no"} options={[["yes", "Everyone"], ["no", "Only planners"]]} onChange={(v) => setF({ ...f, shown: v === "yes" })} />
        </> : <>
          <Field label="What to call it" value={f.title} onChange={set("title")} placeholder="e.g. The yellow house" />
          <Field label="Town, or nearest town" optional value={f.town} onChange={set("town")} placeholder="e.g. Gull Cove" />
          <Field label="Link to the listing" optional inputMode="url" value={f.url} onChange={set("url")} placeholder="e.g. airbnb.ca/rooms/123456" />
          <Field label="Where it's booked or listed" optional value={f.via} onChange={set("via")} placeholder="e.g. Airbnb" hint="Leave this empty if the link is for Airbnb, Vrbo or Booking.com." />
          {isBooked}
          <Choice label="Do you know exactly where it is?" value={spot} options={[["rough", "Only the rough area"], ["exact", "Yes, exactly"]]} onChange={(spot) => setF({ ...f, spot })} />
          {spot === "rough" ? <AskHost /> : <><PlaceField label="Address" optional value={f.address} onType={(e) => typedAddress(e.target.value)} onPick={(at) => found(at, false)} placeholder="e.g. 12 Harbour Road, Gull Cove" />{phone}</>}
          <Choice label="What's around it?" value={f.around} options={AROUND} onChange={(around) => setF({ ...f, around })} />
        </>}
        <Btn kind="main" onClick={save}>{hotel ? "Add the hotel" : "Add the place"}</Btn>
        <p className="soft">{hotel ? "Rooms, check-in times and the rest go on its page, whenever you have them." : "Nobody else sees it until you show it to them."}</p>
      </div>
    </>
  );
}
