import { UNIT_NAMES } from "../../shared/pets.ts";
import { WEIGHT_UNITS, type Weight } from "../../shared/types.ts";
import { Choice, Field } from "./ui.tsx";

export interface WeightTyped { amount: string; unit: Weight["unit"] }
/** Null when nothing is typed, and undefined when it isn't a number. */
export const typedWeight = ({ amount, unit }: WeightTyped): Weight | null | undefined => {
  const n = Number(amount.trim().replace(",", "."));
  return !amount.trim() ? null : n > 0 ? { amount: n, unit } : undefined;
};
export const NOT_A_WEIGHT = "The weight should be a number, like 45.";
/** Pounds or kilograms, whichever they know it in. The app compares either. */
export function WeightField({ label, value, hint, placeholder, onChange }: { label: string; value: WeightTyped; hint?: string; placeholder: string; onChange: (v: WeightTyped) => void }) {
  return (
    <div className="stack tight">
      <Field label={label} optional inputMode="decimal" value={value.amount} onChange={(e) => onChange({ ...value, amount: e.target.value })} placeholder={placeholder} hint={hint} />
      {value.amount.trim() && <Choice value={value.unit} options={WEIGHT_UNITS.map((u) => [u, UNIT_NAMES[u]] as const)} onChange={(unit) => onChange({ ...value, unit })} />}
    </div>
  );
}
