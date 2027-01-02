import { Who } from "../Who.tsx";
import { Souvenirs } from "../Souvenirs.tsx";
import { JobList } from "../Jobs.tsx";
import { useState } from "react";
import type { PackItem } from "../../../shared/types.ts";
import { Bring } from "../Bring.tsx";
import { useTrip } from "../ctx.ts";
import { LeftOut } from "../LookingBar.tsx";
import { Btn, Choice, Field, Head, Icon } from "../ui.tsx";

export function Packing({ first, whose }: { first?: string; whose?: string }) {
  const { trip, me, act } = useTrip();
  const [tab, setTab] = useState<"bring" | "buy" | "jobs" | "mine" | "souvenirs">(first === "souvenirs" || first === "mine" || first === "jobs" ? first : "bring");
  const [mine, buy] = [tab === "mine", tab === "buy"];
  const [title, setTitle] = useState("");
  const [going, setGoing] = useState<string | null>(null);
  const list = trip.packing.filter((p) => p.mine === mine && p.buy === buy);
  const add = async () => { if (title.trim() && (await act("POST", "/packing", { title, mine, buy }))) setTitle(""); };
  return (
    <>
      <Head title="Lists" back={`#/t/${trip.id}/more`}><a className="btn small" href={`#/t/${trip.id}/print/lists`}>Print</a></Head>
      <div className="stack narrow">
        <Choice value={tab} options={[["bring", "To bring"], ["buy", "To buy"], ["jobs", "Jobs"], ["mine", "Just mine"], ["souvenirs", "Souvenirs"]]} onChange={setTab} />
        {tab === "souvenirs" ? <Souvenirs first={whose === "all" ? "all" : "mine"} /> : tab === "jobs" ? <JobList first={first === "jobs" ? whose : undefined} /> : tab === "bring" ? <Bring /> : <>
        {mine && trip.preview ? <LeftOut what="own packing list is" /> : <p className="soft">{mine ? "Only you can see this list." : "Groceries, gas and whatever else you need there. Anyone can check things off."}</p>}
        <ul className="rows">{list.map((p) => (going === p.id ? (
          <li key={p.id} className="stack tight"><p>Take {p.title} off the list?</p><div className="row"><Btn kind="small danger" onClick={() => act("DELETE", `/packing/${p.id}`)}>Take it off</Btn><Btn kind="small" onClick={() => setGoing(null)}>Keep it</Btn></div></li>
        ) : (
          <li key={p.id} className="line">
            <PackCheck item={p} />
            <span className="grow"><b className={p.packed ? "done" : ""}>{p.title}</b></span>
            <span className="acts"><button type="button" className="round" aria-label={`Take ${p.title} off the list`} onClick={() => setGoing(p.id)}><Icon name="close" size={18} /></button></span>
          </li>)))}</ul>
        <form className="addrow" onSubmit={(e) => { e.preventDefault(); void add(); }}><Field label="Add something" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={mine ? "e.g. Rain jacket" : "e.g. Coffee"} /><Btn kind="dark" type="submit">Add</Btn></form>
        </>}
      </div>
    </>
  );
}

/** Checks something off, here and in what's still to pack on the day before. */
export function PackCheck({ item: p }: { item: PackItem }) {
  const { act } = useTrip();
  return <button type="button" className={`check ${p.packed ? "on" : ""}`} role="checkbox" aria-checked={p.packed} aria-label={`${p.title}, ${p.buy ? "bought" : "packed"}`} onClick={() => act("PATCH", `/packing/${p.id}`, { packed: !p.packed })}>{p.packed && <Icon name="check" size={20} />}</button>;
}
