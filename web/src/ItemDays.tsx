import { useState } from "react";
import { rangeText, weekdayText } from "../../shared/dates.ts";
import { TripDays } from "./TripDays.tsx";
import { Btn } from "./ui.tsx";

/** The day something is on, and the last one when it runs longer. A tap moves it, unless they've said it runs longer and are picking where it ends. */
export function ItemDays({ first, last, day, lastDay, runs, onChange }: { first: string; last: string; day: string; lastDay: string; /** Whether this kind of thing can run more than one day. */ runs: boolean; onChange: (day: string, lastDay: string) => void }) {
  const [ending, setEnding] = useState(false);
  const to = runs ? lastDay : "", picking = runs && ending && !!day;
  return (
    <div className="stack tight" role="group" aria-label="Day (optional)">
      <p className="label">Day (optional)</p>
      <p role="status" className="soft">{picking ? `Starts ${weekdayText(day)}. Now tap the last day.` : !day ? "Without a day it stays an idea." : to ? rangeText(day, to) : weekdayText(day)}</p>
      <TripDays first={first} last={last} from={day} to={to} onTap={(d) => { setEnding(false); if (picking && d > day) onChange(day, d); else onChange(d, ""); }} />
      {day && <div className="row">
        {runs && !picking && day < last && <Btn kind="ghost" onClick={() => setEnding(true)}>{to ? "Change the last day" : "Runs more than one day"}</Btn>}
        {to && <Btn kind="ghost" onClick={() => { setEnding(false); onChange(day, ""); }}>One day only</Btn>}
        <Btn kind="ghost" onClick={() => { setEnding(false); onChange("", ""); }}>No day</Btn>
      </div>}
    </div>
  );
}
