import { STATUS_NAMES, type Item } from "../../shared/types.ts";
import { Choice } from "./ui.tsx";

// A copy kept on this phone from before doesn't say, which is firm.
export const isFirm = (i: Pick<Item, "status">): boolean => !i.status || i.status === "firm";

export const StatusTag = ({ item }: { item: Item }) => (isFirm(item) ? null : <span className="tag">{STATUS_NAMES[item.status]}</span>);

/** Over the days, for seeing only what's sure to happen. Each person picks for themselves. */
export const FirmOnly = ({ only, onChange }: { only: boolean; onChange: (only: boolean) => void }) => (
  <div className="narrow"><Choice value={only ? "firm" : "all"} options={[["all", "Everything"], ["firm", "Firm only"]]} onChange={(v) => onChange(v === "firm")} /></div>
);
