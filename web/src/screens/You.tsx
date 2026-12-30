import { useState } from "react";
import { useTrip } from "../ctx.ts";
import { Btn, Head, Sheet } from "../ui.tsx";
import { Face } from "../art.tsx";
import { LineLink } from "../Lines.tsx";

/** Under More, behind your initial: what's about you and nobody else. */
export function You() {
  const { trip, me, planner, act } = useTrip();
  const [switching, setSwitching] = useState(false);
  const T = `#/t/${trip.id}`;
  const others = trip.people.filter((p) => p.id !== me.id && !p.planner);
  return (
    <>
      <Head title="You" back={`${T}/more`} />
      <div className="stack narrow">
        <div className="line"><Face person={me} size={56} /><span className="grow">You're <b>{me.name}</b></span>{!planner && others.length > 0 && <Btn kind="small" onClick={() => setSwitching(true)}>Not you?</Btn>}</div>
        <ul className="rows">
          <li><LineLink href={`${T}/wants`} name="What you want in a place to stay" note={me.wants ? "" : "Say what you want"} /></li>
          <li><LineLink href={`${T}/email`} name="Your email" note={me.email ?? "Add it to get back in from any phone"} /></li>
          <li><LineLink href={`${T}/claude`} name="Use it from Claude" /></li>
        </ul>
      </div>
      {switching && <Sheet title="Who's using this?" unsaved={false} onClose={() => setSwitching(false)}><div className="who">{others.map((p) => <Btn key={p.id} onClick={async () => { if (await act("POST", "/switch", { personId: p.id })) { setSwitching(false); location.hash = T; } }}><Face person={p} size={44} />{p.name}</Btn>)}</div></Sheet>}
    </>
  );
}
