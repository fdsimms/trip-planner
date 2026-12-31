import { useEffect, useState } from "react";
import type { Change, What } from "../../shared/changes.ts";
import { fellThrough } from "../../shared/jobs.ts";
import type { TripView } from "../../shared/types.ts";
import { api } from "./api.ts";
import { ChangeRow, entriesOf, thingOf } from "./ChangeRow.tsx";
import { useTrip } from "./ctx.ts";
import { Btn, Icon } from "./ui.tsx";
import { ItemSheet } from "./screens/Days.tsx";

/** How many are on Home. The rest are a tap away, so that what's waiting for them stays near the top. */
const SHOWN = 3;

/**
 * What others changed since they last looked, and for a planner what's been answered, newest first, each with what it was before (the owner's choice,
 * 30 December 2026, over one line that opens a page). Opening the thing clears it, and so does "Mark all as seen".
 */
export function NewNews() {
  const { trip, me, planner, act, there } = useTrip();
  // It stays open when looking at it has just cleared its row.
  const [open, setOpen] = useState<string | null>(null);
  // What they were just given is in "Your jobs" on this page, which says who from.
  const given = (c: Change) => (c.what === "job" || (c.what === "booking" && !planner)) && !!c.after && c.after.who === me.id && c.before?.who !== me.id && !("done" in c.after && c.after.done);
  // A job nobody is doing after somebody said they can't is under "Check these", with their reason.
  const fell = (c: Change) => planner && c.what === "job" && !!trip.jobs?.some((j) => j.id === c.id && fellThrough(j));
  const all = entriesOf(trip, (trip.changes ?? []).filter((c) => !given(c) && !fell(c)), trip.news ?? [], there.day);
  const item = trip.items.find((i) => i.id === open);
  return (
    <>
      {all.length > 0 && <section>
        <h2>New since you last looked</h2>
        <ul className="rows">
          {all.slice(0, SHOWN).map((e) => <ChangeRow key={e.key} entry={e} when onItem={setOpen} />)}
          {all.length > SHOWN && <li><a className="line" href={`#/t/${trip.id}/changes`}><span className="grow">See all {all.length} changes</span><Icon name="next" /></a></li>}
        </ul>
        <Btn kind="ghost small" onClick={() => act("PUT", "/news/seen", { thing: "all", upTo: all[0].at })}>Mark all as seen</Btn>
      </section>}
      {item && <ItemSheet item={item} onClose={() => setOpen(null)} />}
    </>
  );
}

const newOnes = (trip: TripView): { thing: string; at: string }[] => [...(trip.changes ?? []).map((c) => ({ thing: c.id, at: c.at })), ...(trip.news ?? []).map((n) => ({ thing: thingOf(n), at: n.at }))];
/** What's new about costs, cars or people, for the page that has them all. */
export const newAbout = (trip: TripView, ...what: What[]): string[] => (trip.changes ?? []).filter((c: Change) => what.includes(c.what)).map((c) => c.id);
/** Says someone has been shown what's new about these. With no signal it stays new until the next look. */
export function useSawNews(things: string[]) {
  const { trip, take } = useTrip();
  const here = newOnes(trip).filter((n) => things.includes(n.thing));
  const key = [...new Set(here.map((n) => n.thing))].sort().join(" "), upTo = here.map((n) => n.at).sort().at(-1);
  useEffect(() => {
    if (upTo) api<TripView>("PUT", `/trips/${trip.id}/news/seen`, { things: key.split(" "), upTo }).then(take, () => {});
  }, [key, upTo, trip.id, take]);
}
