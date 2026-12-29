import { useMemo } from "react";

/** "Halifax, Atlantic Time": the city tells them apart, and the name is what people call it. */
function zoneText(zone: string) {
  const city = zone.split("/").at(-1)!.replaceAll("_", " ");
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(0).find((p) => p.type === "timeZoneName")?.value;
  return name ? `${city}, ${name}` : city;
}

export function ZonePicker({ value, onChange, label = "Time where you're going (optional)", none = "Each phone's own" }: { value: string; onChange: (zone: string) => void; label?: string; none?: string }) {
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf("timeZone");
    // One that Claude set by another name is still shown as picked.
    return (value && !all.includes(value) ? [...all, value] : all).map((z) => [z, zoneText(z)] as const).sort((a, b) => a[1].localeCompare(b[1]));
  }, [value]);
  return (
    <label className="field"><span className="label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}><option value="">{none}</option>{zones.map(([z, t]) => <option key={z} value={z}>{t}</option>)}</select>
      <span className="hint">Sets which day is today and what's next on the plan.</span>
    </label>
  );
}
