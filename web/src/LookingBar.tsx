import { stopLooking } from "./looking.ts";
import { go, useTrip } from "./ctx.ts";

/** Across the top while a planner is looking as somebody else. */
export function LookingBar() {
  const { trip, me } = useTrip();
  return (
    <div className="lookingbar">
      <p className="grow"><b>What {me.name} sees</b><span>You can look, not change</span></p>
      <button type="button" className="btn small" onClick={() => { stopLooking(); go(`/t/${trip.id}/people`); }}>Done</button>
    </div>
  );
}

/** Where something is only that person's, so it isn't in what's shown. Nothing when you're looking as yourself. */
export function LeftOut({ what, only = true }: { what: string; only?: boolean }) {
  const { trip, me } = useTrip();
  if (!trip.preview) return null;
  return <div className="note"><b>Left out of this view</b><p>{only ? `${me.name}'s ${what} only ${me.name}'s to see.` : what}</p></div>;
}
