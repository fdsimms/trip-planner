import { useState, type ReactNode } from "react";
import type { Item, PackItem } from "../../../shared/types.ts";
import { addDays, daysBetween, weekdayText } from "../../../shared/dates.ts";
import { stayOn, yourDay } from "../../../shared/rules.ts";
import { datesText, driveText, nameOf, timeText, useTrip } from "../ctx.ts";
import { Btn, Choice, Head, Nothing } from "../ui.tsx";

/** The plan or the lists on paper. What's above the sheet isn't printed. */
export function Print({ what }: { what?: string }) {
  const { trip } = useTrip();
  const lists = what === "lists";
  const [short, setShort] = useState(false);
  // The owner's choice, 29 December 2026: asked for each time and off until ticked, over always or never printing them.
  const [codes, setCodes] = useState(false);
  const back = `#/t/${trip.id}/${lists ? "packing" : "days"}`;
  if (!lists && (!trip.startsOn || !trip.endsOn)) return <><Head title="Print" back={back} /><Nothing title="There's no plan to print yet"><p>Pick the trip's dates first.</p></Nothing></>;
  return (
    <>
      <div className="stack narrow noprint">
        <Head title="Print" back={back} />
        {!lists && <Choice value={short ? "short" : "full"} options={[["full", "Full"], ["short", "Short"]]} onChange={(v) => setShort(v === "short")} />}
        {!lists && !short && <label className="tick"><input type="checkbox" checked={codes} onChange={(e) => setCodes(e.target.checked)} /><span>Include arrival notes and confirmation numbers<span className="soft block">Arrival notes can have door codes and Wi-Fi passwords.</span></span></label>}
        <Btn kind="main" onClick={() => window.print()}>Print</Btn>
      </div>
      <article className="paper narrow">{lists ? <Lists /> : <Plan short={short} codes={codes && !short} />}</article>
    </>
  );
}

const Title = ({ title, sub }: { title: string; sub: ReactNode }) => <header><h1>{title}</h1><p className="soft">{sub}</p></header>;

const Row = ({ time, name, children }: { time?: string; name: string; children?: ReactNode }) => (
  <li><span className="clock">{time}</span><div><b>{name}</b>{children}</div></li>
);

function Plan({ short, codes }: { short: boolean; codes: boolean }) {
  const { trip, me } = useTrip();
  const [first, last] = [trip.startsOn!, trip.endsOn!];
  const row = (i: Item) => (
    <Row key={i.id} time={i.at ? timeText(i.at) : ""} name={i.title}>
      {i.book && <span className="block">Still to book</span>}
      {!short && <>
        {i.until && <span className="block">Until {timeText(i.until)}</span>}
        {i.place && <span className="block">{i.place}</span>}
        {!!i.driveMinutes && <span className="block">{driveText(i.driveMinutes)} of driving</span>}
        {i.note && <span className="block pre">{i.note}</span>}
        {codes && i.confirmation && <span className="block">Confirmation: {i.confirmation}</span>}
      </>}
    </Row>
  );
  return (
    <>
      <Title title={trip.title} sub={<>{datesText(trip)}<span className="block">{me.name}'s plan</span></>} />
      {daysBetween(first, last).map((day) => {
        const items = yourDay(trip.items.filter((i) => i.day === day), me.id).mine;
        const tonight = day < last ? stayOn(trip.stays, day) : undefined;
        const arriving = tonight && (day === first || stayOn(trip.stays, addDays(day, -1)) !== tonight);
        return (
          <section key={day}>
            <h2>{weekdayText(day)}</h2>
            <ul className={short ? "short" : ""}>
              {items.map(row)}
              {tonight && <Row time="Tonight" name={tonight.title}>
                {!short && arriving && <>
                  {(tonight.address || tonight.town) && <span className="block">{tonight.address || tonight.town}</span>}
                  {codes && tonight.arriveNote && <span className="block pre">{tonight.arriveNote}</span>}
                  {codes && tonight.confirmation && <span className="block">Confirmation: {tonight.confirmation}</span>}
                </>}
              </Row>}
              {!items.length && !tonight && <li><span className="clock" /><div>Nothing planned</div></li>}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function Lists() {
  const { trip, me } = useTrip();
  const group = trip.packing.filter((p) => !p.mine && !p.buy);
  const parts: [string, PackItem[]][] = [
    ["Just yours", trip.packing.filter((p) => p.mine)],
    ["You're bringing for everyone", group.filter((p) => p.broughtBy === me.id)],
    ["Others are bringing", group.filter((p) => p.broughtBy && p.broughtBy !== me.id)],
    ["Nobody is bringing yet", group.filter((p) => !p.broughtBy)],
    ["To buy", trip.packing.filter((p) => p.buy)],
  ];
  return (
    <>
      <Title title="Packing list" sub={<>{trip.title}<span className="block">For {me.name}</span></>} />
      {!trip.packing.length && <p>Nothing is on the lists yet.</p>}
      {parts.filter(([, list]) => list.length).map(([title, list]) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul>{list.map((p) => {
            const theirs = title === "Others are bringing";
            return <li key={p.id}>{!theirs && <span className="box" role="img" aria-label={p.packed ? "Done" : "Not done"}>{p.packed ? "✓" : ""}</span>}<div>{p.title}{theirs && <span className="soft block">{nameOf(trip, p.broughtBy)}</span>}</div></li>;
          })}</ul>
        </section>
      ))}
    </>
  );
}
