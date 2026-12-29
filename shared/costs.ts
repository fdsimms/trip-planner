import type { Cost } from "./types.ts";

export interface Owes {
  from: string;
  to: string;
  cents: number;
  currency: Cost["currency"];
}

/** What each person has paid beyond their part (above zero) or still owes (below), in one currency. Always adds up to zero. */
export function balances(costs: Cost[], currency: Cost["currency"]): Map<string, number> {
  const out = new Map<string, number>();
  const add = (id: string, cents: number) => out.set(id, (out.get(id) ?? 0) + cents);
  for (const c of costs) {
    if (c.currency !== currency || !c.split.length) continue;
    add(c.paidBy, c.cents);
    // Cents that don't divide go one each to the first few, so nothing is lost to rounding.
    const each = Math.floor(c.cents / c.split.length);
    const extra = c.cents - each * c.split.length;
    [...c.split].sort().forEach((id, i) => add(id, -(each + (i < extra ? 1 : 0))));
  }
  return out;
}

/** Who pays whom to be even, in few payments. The two currencies are settled separately, since nobody agreed on a rate. */
export function settleUp(costs: Cost[]): Owes[] {
  const out: Owes[] = [];
  for (const currency of ["CAD", "USD"] as const) {
    const all = [...balances(costs, currency)].sort(([a], [b]) => a.localeCompare(b));
    const owed = all.filter(([, n]) => n > 0).map(([id, n]) => ({ id, n }));
    const owing = all.filter(([, n]) => n < 0).map(([id, n]) => ({ id, n: -n }));
    while (owed.length && owing.length) {
      owed.sort((a, b) => b.n - a.n);
      owing.sort((a, b) => b.n - a.n);
      const cents = Math.min(owed[0].n, owing[0].n);
      // A few cents left over from splitting unevenly aren't worth asking anyone for.
      if (cents >= 10) out.push({ from: owing[0].id, to: owed[0].id, cents, currency });
      owed[0].n -= cents;
      owing[0].n -= cents;
      if (!owed[0].n) owed.shift();
      if (!owing[0].n) owing.shift();
    }
  }
  return out;
}
