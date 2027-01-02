import { useState } from "react";
import type { PackItem } from "../../shared/types.ts";
import { useTrip } from "./ctx.ts";
import { PackCheck } from "./screens/Packing.tsx";
import { Btn, Choice, Field, Icon, Remove, Sheet } from "./ui.tsx";
import { Who } from "./Who.tsx";
import { LeftOut } from "./LookingBar.tsx";

const KINDS = [["own", "Everyone brings their own"], ["group", "One for the group"]] as const;

/** To bring: what everyone brings their own of, then what the group needs one of, on one page (the owner's pick, 2 January 2027, over a switch between the two). */
export function Bring() {
  const { trip, me, act } = useTrip();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"own" | "group">("own");
  const [openId, setOpen] = useState<string | null>(null);
  const list = trip.packing.filter((p) => !p.mine && !p.buy);
  const own = list.filter((p) => p.everyone), group = list.filter((p) => !p.everyone);
  const open = list.find((p) => p.id === openId);
  const add = async () => { if (title.trim() && (await act("POST", "/packing", { title, everyone: kind === "own" }))) setTitle(""); };
  const more = (p: PackItem) => <button type="button" className="round" aria-label={`More for ${p.title}`} onClick={() => setOpen(p.id)}><Icon name="dots" size={22} /></button>;
  return (
    <>
      {own.length > 0 && <section><h2>Everyone brings their own</h2>{trip.preview ? <LeftOut what="checkmarks are" /> : <p className="soft">Check off yours. Only you see your checkmarks.</p>}
        <ul className="rows">{own.map((p) => <li key={p.id} className="line">{!trip.preview && <PackCheck item={p} />}<span className="grow"><b className={p.packed ? "done" : ""}>{p.title}</b></span><span className="acts">{more(p)}</span></li>)}</ul></section>}
      {group.length > 0 && <section><h2>One for the group</h2><p className="soft">Say which ones you'll bring.</p>
        <ul className="rows">{group.map((p) => (
          <li key={p.id} className="line">
            {p.broughtBy === me.id && <PackCheck item={p} />}
            <span className="grow"><b className={p.packed ? "done" : ""}>{p.title}</b>{p.broughtBy && <span className="soft">{p.broughtBy === me.id ? "You're bringing it" : <><Who id={p.broughtBy} /> is bringing it</>}</span>}</span>
            <span className="acts">
              {!p.broughtBy && <Btn kind="small" onClick={() => act("PATCH", `/packing/${p.id}`, { bring: true })}>I'll bring it</Btn>}
              {p.broughtBy === me.id && <Btn kind="small ghost" onClick={() => act("PATCH", `/packing/${p.id}`, { bring: false })}>I can't</Btn>}
              {more(p)}
            </span>
          </li>))}</ul></section>}
      <form className="stack tight" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="addrow"><Field label="Add something" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === "own" ? "e.g. Rain jacket" : "e.g. Bug spray"} /><Btn kind="dark" type="submit">Add</Btn></div>
        <Choice named="Who brings it?" value={kind} options={KINDS} onChange={setKind} />
      </form>
      {open && <Sheet title={open.title} unsaved={false} onClose={() => setOpen(null)}>
        <Choice label="Who brings it?" value={open.everyone ? "own" : "group"} options={KINDS} onChange={(v) => act("PATCH", `/packing/${open.id}`, { everyone: v === "own" })} />
        {open.broughtBy && <p className="soft">{open.broughtBy === me.id ? "You're" : <><Who id={open.broughtBy} /> is</>} bringing it.</p>}
        <Remove label="Take it off the list" sure={`Take ${open.title} off the list?`} onRemove={async () => { if (await act("DELETE", `/packing/${open.id}`)) setOpen(null); }} />
      </Sheet>}
    </>
  );
}
