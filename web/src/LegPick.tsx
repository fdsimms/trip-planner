import { weekdayText } from "../../shared/dates.ts";
import type { Leg } from "../../shared/legs.ts";

export function LegPick({ legs, value, onChange }: { legs: Leg[]; value: string; onChange: (key: string) => void }) {
  const picked = legs.find((l) => l.key === value);
  return (
    <label className="field">
      <span className="label">Which leg?</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {legs.map((l) => <option key={l.key} value={l.key}>{l.title}</option>)}
        <option value="">Somewhere else</option>
      </select>
      {picked && <span className="hint">{weekdayText(picked.day)}</span>}
    </label>
  );
}
