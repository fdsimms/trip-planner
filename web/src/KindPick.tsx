import { useId, type ReactNode } from "react";
import type { ItemKind } from "../../shared/types.ts";
import { Icon, type IconName } from "./ui.tsx";

const WAYS: [ItemKind & IconName, string][] = [["flight", "Flight"], ["train", "Train"], ["bus", "Bus"], ["boat", "Boat"], ["drive", "Drive"], ["car", "Rental car"], ["taxi", "Taxi"]];

function Tiles<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, IconName, string][]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="field" role="group" aria-labelledby={id}>
      <span className="label" id={id}>{label}</span>
      <div className="kinds">{options.map(([v, icon, text]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(v)}><Icon name={icon} />{text}</button>)}</div>
    </div>
  );
}

/** What a plan item is. Every way of getting somewhere is under Travel, which starts on a flight. */
export function KindPick({ value, taxi, onChange, children }: { value: ItemKind; /** Whether it can be a taxi, which has a form of its own and can't become one later. */ taxi: boolean; onChange: (kind: ItemKind) => void; /** Goes over "How?" when it's travel. */ children?: ReactNode }) {
  const travel = WAYS.some(([k]) => k === value);
  return (
    <>
      <Tiles label="What kind?" value={travel ? "travel" : value} options={[["do", "star", "Activity"], ["eat", "eat", "Meal"], ["travel", "travel", "Travel"], ["other", "other", "Other"]]}
        onChange={(k) => { if (k !== "travel") onChange(k as ItemKind); else if (!travel) onChange("flight"); }} />
      {travel && <>{children}<Tiles label="How?" value={value} options={WAYS.filter(([k]) => taxi || k !== "taxi").map(([k, text]) => [k, k, text])} onChange={onChange} /></>}
    </>
  );
}
