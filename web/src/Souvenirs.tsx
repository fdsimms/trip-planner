// Presents to bring home and things to remember the trip by, on Lists. Two lists, Mine and Everyone's (the owner's choice, 31 December 2026, over one
// page grouped by who each thing is for).
import { useState } from "react";
import { changed } from "../../shared/edits.ts";
import { amountProblem, likelyCurrency, offeredCurrencies, toCents } from "../../shared/costs.ts";
import { money } from "../../shared/parts.ts";
import type { Souvenir } from "../../shared/types.ts";
import { centsText, useTrip } from "./ctx.ts";
import { useOpened } from "./unsaved.ts";
import { Btn, Choice, Field, Icon, Remove, Sheet } from "./ui.tsx";
import { Who } from "./Who.tsx";
import { LeftOut } from "./LookingBar.tsx";

export function Souvenirs({ first }: { first: "mine" | "all" }) {
  const { trip, me, act } = useTrip();
  const [whose, setWhose] = useState(first);
  const [open, setOpen] = useState<string | "new" | null>(null);
  const list = trip.souvenirs.filter((s) => s.mine === (whose === "mine"));
  const shown = trip.souvenirs.find((s) => s.id === open);
  const row = (s: Souvenir) => {
    const title = s.mine ? s.who || "Me" : s.what;
    const what = s.mine ? s.what || "No idea yet" : "";
    const stop = trip.stops?.find((x) => x.id === s.stopId);
    return (
      <li key={s.id} className="line">
        {(s.mine || s.getBy === me.id) && <button type="button" className={`check ${s.got ? "on" : ""}`} role="checkbox" aria-checked={s.got} aria-label={`${s.who ? `${what} for ${s.who}` : s.what}, got it`} onClick={() => act("PATCH", `/souvenirs/${s.id}`, { got: !s.got })}>{s.got && <Icon name="check" size={20} />}</button>}
        <button type="button" className="grow" onClick={() => setOpen(s.id)}>
          <b className={s.got ? "done" : ""}>{title}</b>
          {what && <span className="soft">{what}</span>}
          {!s.mine && s.getBy && <span className="soft">{s.getBy === me.id ? (s.got ? "You got it" : "You're getting it") : <><Who id={s.getBy} /> {s.got ? "got it" : "is getting it"}</>}</span>}
          {stop && <span className="soft">From {stop.name}</span>}
          {s.cents != null && <span className="soft">{money(s.cents, s.currency!)}</span>}
        </button>
        {!s.mine && !s.getBy && <span className="acts"><Btn kind="small" onClick={() => act("PATCH", `/souvenirs/${s.id}`, { get: true })}>I'll get it</Btn></span>}
        {!s.mine && s.getBy === me.id && !s.got && <span className="acts"><Btn kind="small ghost" onClick={() => act("PATCH", `/souvenirs/${s.id}`, { get: false })}>I can't</Btn></span>}
      </li>
    );
  };
  const parts: [string, Souvenir[]][] = [["Still looking", list.filter((s) => !s.got)], ["Got it", list.filter((s) => s.got)]];
  return (
    <>
      <Choice value={whose} options={[["mine", "Mine"], ["all", "Everyone's"]]} onChange={setWhose} />
      <p className="soft">{whose === "mine" ? "Presents to bring home, and things for yourself. Only you can see these." : "Things to remember the trip by. Everyone can see these."}</p>
      {whose === "mine" && <LeftOut what="own souvenirs are" />}
      {!list.length && !(trip.preview && whose === "mine") && <p>Nothing here yet.</p>}
      {parts.filter(([, some]) => some.length).map(([title, some]) => <section key={title}><h2>{title}</h2><ul className="rows">{some.map(row)}</ul></section>)}
      <Btn kind="dark" onClick={() => setOpen("new")}>Add a souvenir</Btn>
      {(open === "new" || shown) && <SouvenirSheet key={open} souvenir={shown} first={whose} onAdded={setWhose} onClose={() => setOpen(null)} />}
    </>
  );
}

function SouvenirSheet({ souvenir: s, first, onAdded, onClose }: { souvenir?: Souvenir; first: "mine" | "all"; onAdded: (whose: "mine" | "all") => void; onClose: () => void }) {
  const { trip, me, act, say } = useTrip();
  const [kind, setKind] = useState<"someone" | "me" | "all">(s ? (!s.mine ? "all" : s.who ? "someone" : "me") : first === "all" ? "all" : "someone");
  const [who, setWho] = useState(s?.who ?? "");
  const [what, setWhat] = useState(s?.what ?? "");
  const [stopId, setStopId] = useState(s?.stopId ?? "");
  const [price, setPrice] = useState(centsText(s?.cents ?? null));
  const [currency, setCurrency] = useState(s?.currency ?? likelyCurrency(trip));
  const cents = price.trim() ? toCents(price) : null;
  const body = { who: kind === "someone" ? who : "", what, stopId: stopId || null, cents, currency: cents == null ? null : currency };
  const [was] = useOpened(body);
  const [, edited] = useOpened({ kind, who, what, stopId, price, currency });
  const save = async () => {
    if (kind === "someone" && !who.trim()) return say("Type who it's for.", true);
    if (kind !== "someone" && !what.trim()) return say("Say what it is.", true);
    if (price.trim() && cents == null) return say("Type the price as a number, like 12.50.", true);
    const parts = cents != null && amountProblem(cents, currency);
    if (parts) return say(parts, true);
    if (!(await act(s ? "PATCH" : "POST", s ? `/souvenirs/${s.id}` : "/souvenirs", s ? changed(was, body, [["cents", "currency"]]) : { ...body, shared: kind === "all" }, s ? "Saved" : "Added"))) return;
    if (!s) onAdded(kind === "all" ? "all" : "mine");
    onClose();
  };
  const kinds = [["someone", "Someone"], ["me", "Me"], ["all", "All of us"]] as const;
  return (
    <Sheet title={s ? "Change this" : "Add a souvenir"} unsaved={edited} onClose={onClose}>
      {/* One that's there already stays private or the group's, so nothing is shared or taken away by an edit. */}
      {(!s || s.mine) && <Choice label="Who is it for?" value={kind} options={s ? kinds.slice(0, 2) : kinds} onChange={setKind} />}
      {kind === "someone" && <Field label="Name" value={who} onChange={(e) => setWho(e.target.value)} placeholder="e.g. Grandpa" />}
      <Field label={kind === "someone" ? "What" : "What is it?"} optional={kind === "someone"} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="e.g. Tea" />
      {!!trip.stops?.length && <label className="field"><span className="label">Where to get it <span className="soft">(optional)</span></span><select value={stopId} onChange={(e) => setStopId(e.target.value)}><option value="">Any stop</option>{trip.stops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
      <Field label="Price paid" optional inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 12.00" hint="It isn't added to Costs." />
      {price.trim() && <Choice value={currency} options={offeredCurrencies(trip).map((c) => [c, c] as const)} onChange={setCurrency} />}
      <Btn kind="main" onClick={save}>{s ? "Save" : "Add"}</Btn>
      {s && (s.mine || !s.getBy || s.getBy === me.id) && <Remove label="Delete it" sure={s.mine ? "Delete this?" : "Delete this for everyone?"} onRemove={async () => { if (await act("DELETE", `/souvenirs/${s.id}`, undefined, "Deleted")) onClose(); }} />}
    </Sheet>
  );
}
