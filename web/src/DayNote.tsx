import { useState } from "react";
import { weekdayText } from "../../shared/dates.ts";
import { useTrip } from "./ctx.ts";
import { Btn, Field, Sheet } from "./ui.tsx";

/** A note on one day, above its plan. Planners write it. */
export function DayNote({ day }: { day: string }) {
  const { trip, planner, act } = useTrip();
  const note = trip.dayNotes?.[day] ?? "";
  const [text, setText] = useState<string | null>(null);
  return (
    <>
      {note && <p className="note pre">{note}</p>}
      {planner && <Btn kind="ghost" onClick={() => setText(note)}>{note ? "Change the note" : "Add a note"}</Btn>}
      {text != null && <Sheet title={`Note for ${weekdayText(day)}`} unsaved={text !== note} onClose={() => setText(null)}>
        <Field label="What should everyone know that day?" area maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Bring cash. There are no bank machines past the pier." />
        <Btn kind="main" onClick={async () => { if (await act("PUT", `/days/${day}`, { note: text }, "Saved")) setText(null); }}>Save</Btn>
      </Sheet>}
    </>
  );
}
