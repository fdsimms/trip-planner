import { go, useTrip } from "./ctx.ts";
import { Choice } from "./ui.tsx";

/** What's under the Days tab: the plan and the ideas, and before there are dates, choosing them too. */
export function DaysSwitch({ on }: { on: "days" | "draft" | "ideas" }) {
  const { trip } = useTrip();
  const options = trip.startsOn ? [["days", "The plan"], ["ideas", "Ideas"]] as const : [["days", "Choose dates"], ["draft", "Draft plan"], ["ideas", "Ideas"]] as const;
  return <div className="narrow"><Choice value={on} options={options} onChange={(v) => go(`/t/${trip.id}/${v}`)} /></div>;
}
