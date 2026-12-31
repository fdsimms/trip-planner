import { useRef, useState } from "react";
import { callLink, manyCountries, MOST_NUMBER, textLink } from "../../shared/calling.ts";
import type { Found } from "../../shared/places.ts";
import type { Person } from "../../shared/types.ts";
import { api } from "./api.ts";
import { useTrip } from "./ctx.ts";
import { Btn, Field, Icon, Sheet } from "./ui.tsx";
import { useOpened } from "./unsaved.ts";

// Phone numbers: a place's on its card and its page, and a person's in Who's coming. Pressing one opens the phone's own calling or texting, and nothing
// here knows whether anybody called.

/** On a computer the number itself is what's used, so it's always beside the button. */
export const PlaceNumber = ({ phone }: { phone: string }) => <p>Phone number<br /><b className="code">{phone}</b></p>;
export const CallLink = ({ phone, name, kind = "" }: { phone: string; name: string; kind?: string }) => <a className={`btn ${kind}`} href={callLink(phone)} aria-label={`Call ${name}`}>Call</a>;

/** Beside a name in Who's coming (the owner's choice, 31 December 2026, over a page that opens from the name). */
export const CallOrText = ({ person: p }: { person: Person }) => <>
  <a className="round" href={callLink(p.phone!)} aria-label={`Call ${p.name}`}><Icon name="call" size={20} /></a>
  <a className="round" href={textLink(p.phone!)} aria-label={`Text ${p.name}`}><Icon name="text" size={20} /></a>
</>;

export const EVERYONE_SEES = "Everyone on the trip can see it.";

/** `from` is the number the map gave, to say where it came from for as long as it's the one in the field. */
export function NumberField({ value, from, hint, ...rest }: { value: string; from?: string; hint?: string; optional?: boolean; autoComplete?: string; onChange: (e: { target: { value: string } }) => void }) {
  const { trip } = useTrip();
  const many = manyCountries(trip);
  const said = [from && value === from ? "This came from the map, so check that it's right." : hint, many && !value.trim().startsWith("+") && "Start with the country code, such as +1."].filter(Boolean);
  return <Field label="Phone number" type="tel" maxLength={MOST_NUMBER} value={value} placeholder={many ? "e.g. +1 902-555-0142" : "e.g. 902-555-0142"} hint={said.length ? said.join(" ") : undefined} {...rest} />;
}

/** Fills in a place's number once it's picked from the suggestions, when the map has one. What somebody typed stays, and what the last place filled in goes. */
export function useMapNumber(set: (next: (was: string) => string) => void): { ask: (at: Found) => void; from: string } {
  const { trip } = useTrip();
  const [from, setFrom] = useState("");
  const turn = useRef(0);
  const ask = (at: Found) => {
    const mine = ++turn.current;
    set((was) => (was === from ? "" : was));
    setFrom("");
    if (!at.id) return;
    api<{ phone: string }>("POST", `/trips/${trip.id}/places/number`, { id: at.id }, 8000).then(({ phone }) => {
      if (!phone || mine !== turn.current) return;
      setFrom(phone);
      set((was) => was || phone);
    }, () => { /* It can be typed. */ });
  };
  return { ask, from };
}

/** Your own. Anyone can leave theirs out, and nothing asks for it. */
export function MyNumberSheet({ onClose }: { onClose: () => void }) {
  const { trip, me, act } = useTrip();
  const [phone, setPhone] = useState(me.phone ?? "");
  const [, edited] = useOpened(phone);
  const by = trip.people.find((p) => p.id === me.phoneBy?.by)?.name;
  const save = async (phone: string, done: string) => { if (await act("PATCH", `/people/${me.id}`, { phone }, done)) onClose(); };
  return (
    <Sheet title="Your phone number" unsaved={edited} onClose={onClose}>
      <NumberField value={phone} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} hint={`${by ? `${by} added it. ` : ""}${EVERYONE_SEES}`} />
      <Btn kind="main" disabled={!edited} onClick={() => save(phone, "Saved")}>Save</Btn>
      {me.phone && <Btn kind="ghost" onClick={() => save("", "Your number is off the trip")}>Take my number off</Btn>}
    </Sheet>
  );
}
