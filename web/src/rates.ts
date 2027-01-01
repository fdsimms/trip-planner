import { useEffect, useState } from "react";
import type { Rates } from "../../shared/rates.ts";
import { api } from "./api.ts";

/** Today's exchange rates, asked for only when they're needed. Null while they're on their way, and when there are none. */
export function useRates(needed: boolean): { rates: Rates | null; asking: boolean } {
  const [rates, setRates] = useState<Rates | null | "asking">("asking");
  useEffect(() => { if (needed) api<{ rates: Rates | null }>("GET", "/rates").then((r) => setRates(r.rates), () => setRates(null)); }, [needed]);
  return { rates: rates === "asking" ? null : rates, asking: rates === "asking" };
}
