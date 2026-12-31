import { useState } from "react";
import { mayChangePet, PET_NAMES, petWord, weightText } from "../../../shared/pets.ts";
import { PET_KINDS, type Pet } from "../../../shared/types.ts";
import { changed } from "../../../shared/edits.ts";
import { PAINT_NAMES, PAINTS } from "../art.tsx";
import { Ballot } from "../Answers.tsx";
import { nameOf, names, useTrip } from "../ctx.ts";
import { PetFace } from "../petArt.tsx";
import { Btn, Choice, Field, Icon, Remove, Sheet } from "../ui.tsx";
import { useOpened } from "../unsaved.ts";
import { NOT_A_WEIGHT, typedWeight, WeightField } from "../WeightField.tsx";
import { Who } from "../Who.tsx";

/** Pets, on a list of their own under the people (the owner's choice, 31 December 2026, over a line under whoever is bringing one). */
export function Pets() {
  const { trip, me } = useTrip();
  const [open, setOpen] = useState<string | null>(null);
  const pets = trip.pets ?? [], shown = pets.find((p) => p.id === open);
  return (
    <section className="stack tight"><h2>Pets</h2>
      {pets.length > 0 && <ul className="rows">{pets.map((p) => (
        <li key={p.id} className="someone"><button type="button" className="line" onClick={() => setOpen(p.id)}><PetFace pet={p} size={44} />
          <span className="grow"><span className="named"><b>{p.name}</b>{p.good && <span className="tag">Good {petWord(p.kind)}</span>}</span><span className="soft">With {names([...p.people].sort((a, b) => Number(b === me.id) - Number(a === me.id)).map((id) => (id === me.id ? "you" : nameOf(trip, id))))}</span></span><Icon name="next" />
        </button></li>
      ))}</ul>}
      <Btn onClick={() => setOpen("new")}><Icon name="plus" size={20} />Add a pet</Btn>
      {(shown || open === "new") && <PetSheet key={open} pet={shown} onClose={() => setOpen(null)} />}
    </section>
  );
}

function PetSheet({ pet, onClose }: { pet?: Pet; onClose: () => void }) {
  const { trip, me, planner, act, say } = useTrip();
  const [f, setF] = useState({ name: pet?.name ?? "", kind: pet?.kind ?? ("dog" as Pet["kind"]), people: pet?.people ?? (planner ? [] : [me.id]), weight: { amount: pet?.weight ? String(pet.weight.amount) : "", unit: pet?.weight?.unit ?? "lb" }, note: pet?.note ?? "" });
  const weight = typedWeight(f.weight), body = { ...f, weight: weight ?? null };
  const [was] = useOpened(body), [, edited] = useOpened(f);
  const called = f.name.trim() || "the pet";
  const save = async () => {
    if (!f.name.trim()) return say("Type the pet's name.", true);
    if (weight === undefined) return say(NOT_A_WEIGHT, true);
    if (!f.people.length) return say(`Pick who's bringing ${called}.`, true);
    if (await act(pet ? "PATCH" : "POST", pet ? `/pets/${pet.id}` : "/pets", pet ? changed(was, body) : body, pet ? "Saved" : "Added")) onClose();
  };
  if (pet && !mayChangePet(pet, me.id, planner)) return (
    <Sheet title={pet.name} unsaved={false} onClose={onClose}>
      <PetFace pet={pet} size={96} />
      <div>{pet.kind !== "other" && <p>{PET_NAMES[pet.kind]}</p>}<p>With {names(pet.people.map((id) => nameOf(trip, id)))}</p>{pet.weight && <p>{weightText(pet.weight)}</p>}{pet.note && <p className="pre">{pet.note}</p>}</div>
      <WhosGood pet={pet} />
    </Sheet>
  );
  return (
    <Sheet title={pet?.name ?? "Add a pet"} unsaved={edited} onClose={onClose}>
      {pet && <div className="paints" role="group" aria-label="Color">{PAINTS.map((_, i) => <button type="button" key={i} aria-label={PAINT_NAMES[i]} aria-pressed={pet.color === i} onClick={() => act("PATCH", `/pets/${pet.id}`, { color: i })}><PetFace pet={{ color: i, kind: f.kind }} size={44} /></button>)}</div>}
      <Field label="Name" maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Biscuit" />
      <Choice label="What kind of pet?" value={f.kind} options={PET_KINDS.map((k) => [k, PET_NAMES[k]] as const)} onChange={(kind) => setF({ ...f, kind })} />
      <div className="field" role="group" aria-label={`Who's bringing ${called}?`}><span className="label">Who's bringing {called}?</span><div className="choice wrap">{trip.people.map((p) => <button type="button" key={p.id} aria-pressed={f.people.includes(p.id)} onClick={() => setF({ ...f, people: f.people.includes(p.id) ? f.people.filter((x) => x !== p.id) : [...f.people, p.id] })}><Who id={p.id} you="Me" /></button>)}</div><p className="hint">They're asked if {called} can stay at each place, and they pay any pet fee.</p></div>
      <WeightField label="Weight" value={f.weight} onChange={(weight) => setF({ ...f, weight })} placeholder="e.g. 45" hint="Some places have a limit." />
      <Field label="Anything else a host should know?" optional maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. House-trained, and good with kids" />
      <Btn kind="main" onClick={save}>{pet ? "Save" : "Add"}</Btn>
      {pet && <WhosGood pet={pet} />}
      {pet && <Remove label={`Take ${pet.name} off the trip`} sure={`Take ${pet.name} off the trip for everyone?`} onRemove={async () => { if (await act("DELETE", `/pets/${pet.id}`, undefined, "Taken off")) onClose(); }} />}
    </Sheet>
  );
}

/** The owner's joke, and there's only one answer. It's kept, and nothing waits for it. Pressing it again takes it back. */
function WhosGood({ pet }: { pet: Pet }) {
  const { act } = useTrip();
  const asks = `Who's a good ${petWord(pet.kind)}?`;
  return <section className="stack tight"><h3>{asks}</h3><Ballot label={asks} options={[{ text: "Me" }]} picked={pet.good ? 0 : null} onPick={() => act("PUT", `/pets/${pet.id}/good`, { good: !pet.good })} /></section>;
}
