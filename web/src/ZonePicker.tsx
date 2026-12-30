import { useMemo } from "react";
import { addDays, daysBetween, weekdayText, zoneCity } from "../../shared/dates.ts";
import type { TimeChange } from "../../shared/types.ts";
import { Btn, Icon } from "./ui.tsx";

/** "Halifax, Atlantic Time": the city tells them apart, and the name is what people call it now, since a place can have changed zones. */
function zoneText(zone: string) {
  const city = zoneCity(zone);
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value;
  return name ? `${city}, ${name}` : city;
}

function ZoneSelect({ label, value, empty, onChange }: { label: string; value: string; empty: string; onChange: (zone: string) => void }) {
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf("timeZone");
    // One that Claude set by another name is still shown as picked.
    return (value && !all.includes(value) ? [...all, value] : all).map((z) => [z, zoneText(z)] as const).sort((a, b) => a[1].localeCompare(b[1]));
  }, [value]);
  return (
    <label className="field"><span className="label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}><option value="">{empty}</option>{zones.map(([z, t]) => <option key={z} value={z}>{t}</option>)}</select>
    </label>
  );
}

/** The trip's time zone, and the days it changes on. Changes need dates, so there are none to add without both. */
export function ZonePicker({ value, changes, from, to, onChange }: { value: string; changes: TimeChange[]; from: string; to: string; onChange: (zone: string, changes: TimeChange[]) => void }) {
  // The first day is the starting zone's.
  const days = from && to ? daysBetween(addDays(from, 1), to) : [];
  const free = days.filter((d) => !changes.some((c) => c.from === d));
  const change = (i: number, more: Partial<TimeChange>) => onChange(value, changes.map((c, n) => (n === i ? { ...c, ...more } : c)));
  return (
    <div className="stack tight">
      <ZoneSelect label="Time where you're going (optional)" value={value} empty="Each phone's own" onChange={(zone) => onChange(zone, changes)} />
      {changes.map((c, i) => (
        <div key={i} className="note" role="group" aria-label="Then it changes">
          <b>Then it changes</b>
          <label className="field"><span className="label">From</span>
            {/* A day that's no longer on the trip stays listed, so it's seen and can be taken off. */}
            <select value={c.from} onChange={(e) => change(i, { from: e.target.value })}>{[...new Set([...days, c.from])].sort().filter((d) => d === c.from || free.includes(d)).map((d) => <option key={d} value={d}>{weekdayText(d)}</option>)}</select>
          </label>
          <ZoneSelect label="To" value={c.zone} empty="Pick a time zone" onChange={(zone) => change(i, { zone })} />
          <Btn kind="ghost" onClick={() => onChange(value, changes.filter((_, n) => n !== i))}>Take this off</Btn>
        </div>
      ))}
      {free.length > 0 && changes.length < 10 && <Btn kind="ghost" onClick={() => onChange(value, [...changes, { from: free[0], zone: "" }])}><Icon name="plus" size={20} />{changes.length ? "The time changes again" : "The time changes partway"}</Btn>}
      <p className="hint">{changes.length ? "Pick the day you land or cross over. " : ""}Sets which day is today and what's next on the plan. On the first day, each phone uses its own clock.</p>
    </div>
  );
}
