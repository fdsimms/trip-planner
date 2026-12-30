import type { Stay } from "../../shared/types.ts";
import { useTrip } from "./ctx.ts";
import { Btn, Sheet } from "./ui.tsx";

// A place that's booked while only planners can see it leaves everyone else thinking there's nowhere to sleep. So it's asked about as soon as it's
// booked, and said on its page and on Home until it's shown (the owner's choice, 30 December 2026, over only saying it).

const Show = ({ stay: s, onDone }: { stay: Stay; onDone?: () => void }) => {
  const { act } = useTrip();
  return <Btn kind="main" onClick={async () => { if (await act("PATCH", `/stays/${s.id}`, { shown: true }, "Everyone can see it now")) onDone?.(); }}>Show it to everyone</Btn>;
};

export const AskToShow = ({ stay: s, onClose }: { stay: Stay; onClose: () => void }) => (
  <Sheet title="Show it to everyone?" unsaved={false} onClose={onClose}>
    <p>{s.title} is marked as booked. Only planners can see it{s.checkIn && s.checkOut ? ", so everyone else still sees nowhere to sleep on those nights" : ""}.</p>
    <Show stay={s} onDone={onClose} />
    <Btn onClick={onClose}>Not yet</Btn>
  </Sheet>
);

/** On the page of a place that only planners see. */
export const OnlyPlanners = ({ stay: s }: { stay: Stay }) => (
  <div className="note">
    <p><b>{s.booked ? "Booked, but only planners see this." : "Only planners see this."}</b></p>
    {s.booked && s.checkIn && s.checkOut && <p>Everyone else sees nowhere to sleep on those nights.</p>}
    {s.booked && s.totalCents != null && <p>Its price isn't in Costs.</p>}
    <Show stay={s} />
  </div>
);
