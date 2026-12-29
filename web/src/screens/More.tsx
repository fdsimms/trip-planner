import { useState } from "react";
import { offeredCurrencies, settleUp, usedCurrencies } from "../../../shared/costs.ts";
import { outsideDays } from "../../../shared/rules.ts";
import { CURRENCIES, CURRENCY_NAMES } from "../../../shared/types.ts";
import { money } from "../../../shared/parts.ts";
import { api } from "../api.ts";
import { datesText, go, useTrip } from "../ctx.ts";
import { Btn, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { StopsSheet } from "../Stops.tsx";
import { Face } from "../art.tsx";
import { ScenePicker } from "../ScenePicker.tsx";
import { ZonePicker } from "../ZonePicker.tsx";

export function More() {
  const { trip, me, planner, act } = useTrip();
  const [sheet, setSheet] = useState<"trip" | "switch" | "currencies" | "stops" | null>(null);
  const T = `#/t/${trip.id}`;
  const open = trip.questions.filter((q) => q.mine == null && q.settled == null).length;
  const needed = trip.packing.filter((p) => !p.mine && !p.buy && !p.broughtBy).length;
  const mine = settleUp(trip.costs).filter((o) => o.from === me.id || o.to === me.id);
  const rows: [string, string, string][] = [
    ["dates", "Trip dates", datesText(trip)],
    ["questions", "Questions", open ? `${open} waiting for you` : ""],
    ["notes", "Good to know", ""],
    ["packing", "Lists", needed ? `${needed} ${needed === 1 ? "thing" : "things"} nobody is bringing yet` : "To bring and to buy"],
    ["costs", "Costs", mine.length === 1 ? (mine[0].from === me.id ? `You owe ${money(mine[0].cents, mine[0].currency)}` : `You're owed ${money(mine[0].cents, mine[0].currency)}`) : mine.length ? "Not even yet" : ""],
    ["people", "Who's coming", `${trip.people.length} people`],
    ["wants", "What you want in a place to stay", me.wants ? "" : "Say what you want"],
    ["email", "Your email", me.email ?? "Add it to get back in from any phone"],
    ["claude", "Use it from Claude", ""],
  ];
  if (trip.sendsIn) rows.splice(-2, 0, ["send", "Send things in", trip.sent?.length ? `${trip.sent.length} waiting` : "Forward a booking or a screenshot"]);
  const others = trip.people.filter((p) => p.id !== me.id && !p.planner);
  return (
    <>
      <Head title="More" />
      <div className="stack narrow">
        <ul className="rows">{rows.map(([p, a, b]) => <li key={p}><a className="line" href={`${T}/${p}`}><span className="grow"><b>{a}</b>{b && <span className="soft">{b}</span>}</span><Icon name="next" /></a></li>)}
          {planner && <li><button type="button" className="line" onClick={() => setSheet("stops")}><span className="grow"><b>Stops</b><span className="soft">{trip.stops?.length ? trip.stops.map((s) => s.name).join(", ") : "For a trip that moves around"}</span></span><Icon name="next" /></button></li>}
          {planner && <li><button type="button" className="line" onClick={() => setSheet("currencies")}><span className="grow"><b>Currencies</b><span className="soft">{offeredCurrencies(trip).join(", ")}</span></span><Icon name="next" /></button></li>}</ul>
        <div className="line"><Face person={me} size={44} /><span className="grow">You're <b>{me.name}</b></span>{!planner && others.length > 0 && <Btn kind="small" onClick={() => setSheet("switch")}>Not you?</Btn>}</div>
        {planner && <Btn onClick={() => setSheet("trip")}>Change the trip's name, dates or drawing</Btn>}
        <a href="#/">See all your trips</a>
      </div>
      {sheet === "switch" && <Sheet title="Who's using this?" onClose={() => setSheet(null)}><div className="who">{others.map((p) => <Btn key={p.id} onClick={async () => { if (await act("POST", "/switch", { personId: p.id })) { setSheet(null); location.hash = T; } }}><Face person={p} size={44} />{p.name}</Btn>)}</div></Sheet>}
      {sheet === "stops" && <StopsSheet onClose={() => setSheet(null)} />}
      {sheet === "currencies" && <CurrencySheet onClose={() => setSheet(null)} />}
      {sheet === "trip" && <TripSheet onClose={() => setSheet(null)} />}
    </>
  );
}

function CurrencySheet({ onClose }: { onClose: () => void }) {
  const { trip, act } = useTrip();
  const used = usedCurrencies(trip);
  const [picked, setPicked] = useState(offeredCurrencies(trip));
  return (
    <Sheet title="Currencies" onClose={onClose}>
      <p>Pick the ones you'll pay in. Money forms offer only these.</p>
      <div className="choice wrap">{CURRENCIES.map((c) => <button type="button" key={c} aria-label={CURRENCY_NAMES[c]} aria-pressed={picked.includes(c)} disabled={used.includes(c)} onClick={() => setPicked(picked.includes(c) ? picked.filter((x) => x !== c) : [...picked, c])}>{c}</button>)}</div>
      <ul>{CURRENCIES.map((c) => <li key={c} className="soft">{c}: {CURRENCY_NAMES[c]}</li>)}</ul>
      {used.length > 0 && <p className="hint">{used.join(", ")} can't be turned off, because something on the trip is already in {used.length === 1 ? "it" : "them"}.</p>}
      <Btn kind="main" disabled={!picked.length} onClick={async () => { if (await act("PATCH", "", { currencies: picked }, "Saved")) onClose(); }}>Save</Btn>
    </Sheet>
  );
}

function TripSheet({ onClose }: { onClose: () => void }) {
  const { trip, act, say } = useTrip();
  const [f, setF] = useState({ title: trip.title, startsOn: trip.startsOn ?? "", endsOn: trip.endsOn ?? "", timeZone: trip.timeZone ?? "", timeChanges: trip.timeChanges ?? [] });
  const [scene, setScene] = useState(trip.scene);
  const clears = !trip.startsOn && !f.startsOn && !f.endsOn;
  const lost = f.startsOn && f.endsOn ? outsideDays(trip.items, f.startsOn, f.endsOn).length : 0;
  return (
    <Sheet title="Change the trip" onClose={onClose}>
      <Field label="Where you're going" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <ScenePicker value={scene} onChange={setScene} />
      <div className="two"><Field label="First day" type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /><Field label="Last day" type="date" min={f.startsOn} value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></div>
      {clears && <p className="hint">Leave the days empty while you're still choosing dates.</p>}
      <ZonePicker value={f.timeZone} changes={f.timeChanges} from={f.startsOn} to={f.endsOn} onChange={(timeZone, timeChanges) => setF({ ...f, timeZone, timeChanges })} />
      {lost > 0 && <p className="note off">{lost === 1 ? "1 thing is" : `${lost} things are`} planned outside these days. {lost === 1 ? "It" : "They"} will go back to Ideas, keeping {lost === 1 ? "its" : "their"} times.</p>}
      <Btn kind="main" onClick={async () => { if (await act("PATCH", "", { ...f, scene }, "Saved")) onClose(); }}>Save</Btn>
      <Remove label="Delete this trip" sure={`Delete ${trip.title}${trip.people.length > 1 ? ` for all ${trip.people.length} people` : ""}? The places, the plan, the lists and the costs go with it, and it can't be brought back.`}
        onRemove={async () => { try { await api("DELETE", `/trips/${trip.id}`); go("/"); } catch (e) { say((e as Error).message, true); } }} />
    </Sheet>
  );
}

/** Whatever doesn't belong to a day: phone numbers, where the photos go, what to do if the car breaks down. */
export function Notes() {
  const { trip, planner, act } = useTrip();
  const [text, setText] = useState<string | null>(null);
  const linked = trip.notes.split(/(https?:\/\/[^\s]+)/).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noreferrer">{t}</a> : t));
  return (
    <>
      <Head title="Good to know" back={`#/t/${trip.id}/more`} />
      <div className="stack narrow">
        {text != null ? <><Field label="What should everyone be able to look up?" area maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={"e.g. Rental car help: 555-0100\nShared photo album: https://..."} /><Btn kind="main" onClick={async () => { if (await act("PATCH", "", { notes: text }, "Saved")) setText(null); }}>Save</Btn></>
          : <>{trip.notes ? <p className="pre">{linked}</p> : <p>{planner ? "Phone numbers, the photo album, what to do if the car breaks down. It works without a signal." : "Nothing here yet."}</p>}{planner && <Btn onClick={() => setText(trip.notes)}>{trip.notes ? "Change this" : "Add something"}</Btn>}</>}
      </div>
    </>
  );
}
