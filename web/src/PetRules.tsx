import type { ReactNode } from "react";
import type { Item, Person, Pet, Stay, StayFacts } from "../../shared/types.ts";
import { money, petFacts } from "../../shared/parts.ts";
import { askAllowed, askHost, canComeText, feePayers, petGroups, petsOn, petsThere, petsWith } from "../../shared/pets.ts";
import { sleepers } from "../../shared/rules.ts";
import type { PlannedLine } from "../../shared/costs.ts";
import { names, send, useTrip } from "./ctx.ts";
import { PetFace } from "./petArt.tsx";
import { Btn, Choice, Field } from "./ui.tsx";
import { WeightField, type WeightTyped } from "./WeightField.tsx";

type Said = "yes" | "no" | "unknown";
export const YES_NO: readonly (readonly [Said, string])[] = [["yes", "Yes"], ["no", "No"], ["unknown", "Don't know"]];

/** What a planner fills in about pets at a place: `said` is what they've picked since they opened it, by `petKey`. */
export interface PetsTyped { said: Record<string, Said>; fee: string; most: WeightTyped }

/** `here` is who's staying there, as it's picked on the page. */
export function PetRules({ stay, here, value: f, currency, rules, onChange }: { stay: Stay; here: Person[]; value: PetsTyped; currency: StayFacts["currency"]; rules: ReactNode; onChange: (v: PetsTyped) => void }) {
  const { trip, me, say } = useTrip();
  const groups = petGroups(petsWith(trip.pets, here));
  const is = (key: string): Said => f.said[key] ?? stay.pets?.[key] ?? "unknown";
  const ask = groups.filter((g) => is(g.key) === "unknown").flatMap((g) => g.pets), message = askHost(ask);
  const payers = feePayers(trip.pets, here), who = names([...payers.filter((p) => p.id === me.id).map(() => "You"), ...payers.filter((p) => p.id !== me.id).map((p) => p.name)]);
  return (
    <>
      {groups.map((g) => <Choice key={g.key} label={askAllowed(g)} value={is(g.key)} options={YES_NO} onChange={(v) => onChange({ ...f, said: { ...f.said, [g.key]: v } })} />)}
      {ask.length > 0 && <div className="note"><p><b>Ask the host before you book</b></p><p className="quote">{message}</p><Btn onClick={() => send(message, say)}>Copy this message</Btn></div>}
      {groups.some((g) => is(g.key) !== "no") && <>
        <Field label={`Pet fee, in ${currency}`} optional inputMode="decimal" value={f.fee} onChange={(e) => onChange({ ...f, fee: e.target.value })} placeholder="e.g. 75" hint={`${who ? `${who} ${payers.length > 1 || payers[0].id === me.id ? "pay" : "pays"} this, so leave` : "Leave"} it out of the price for the whole place. Type 0 if there isn't one.`} />
        <WeightField label="The most each pet can weigh" value={f.most} onChange={(most) => onChange({ ...f, most })} placeholder="e.g. 60" />
      </>}
      {rules}
    </>
  );
}

/** On a place's page, for everyone: what's known about the pets that would be there. `fee` is what's left to pay of it, once the place is booked. */
export function PetsHere({ stay: s, fee, onPay }: { stay: Stay; fee?: PlannedLine; onPay: (fee: PlannedLine) => void }) {
  const { trip, me, planner } = useTrip();
  const there = petsThere(trip.pets, sleepers(s, trip.people), me.id);
  if (!there.pets.length) return null;
  const { lines, flags } = petFacts(s, there), paid = s.booked && trip.costs.some((c) => c.stayId === s.id && c.petFee);
  return (
    <section><h2>Pets</h2>
      <div className="stack tight">
        {flags.map((f) => <p key={f.title} className={`note ${f.kind}`}><b>{f.title}</b>{f.text && <><br />{f.text}</>}</p>)}
        {(lines.length > 0 || paid) && <div>{lines.map((l) => <p key={l} className="pre">{l}</p>)}{paid && <p>{fee ? `${money(fee.paid, fee.currency)} of the pet fee is paid already.` : "The pet fee is paid."}</p>}</div>}
        {fee && (planner || fee.people.includes(me.id)) && <Btn onClick={() => onPay(fee)}>Add the pet fee as paid</Btn>}
      </div>
    </section>
  );
}

/** "Can Biscuit come?" for something on the plan, for each pet. It's only ever a note (the owner's choice, 31 December 2026, over leaving pets off the plan). */
export function CanComeFields({ pets, value, onChange }: { pets: Pet[]; value: (pet: string) => Said; onChange: (pet: string, v: Said) => void }) {
  return <>{pets.map((p) => <Choice key={p.id} label={`Can ${p.name} come?`} value={value(p.id)} options={YES_NO} onChange={(v) => onChange(p.id, v)} />)}</>;
}
/** The same as it's shown, once somebody has said. */
export function CanCome({ item }: { item: Item }) {
  const { trip } = useTrip();
  return <>{petsOn(item, trip.pets).map((x) => <span key={x.pet.id} className="soft petline"><PetFace pet={x.pet} size={20} /><span>{canComeText(x)}</span></span>)}</>;
}
