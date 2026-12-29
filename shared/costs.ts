import { money } from "./parts.ts";
import type { Cost } from "./types.ts";

export interface Owes {
  from: string;
  to: string;
  cents: number;
  currency: Cost["currency"];
}

/** What each person it was for owes of one cost: their own amount where one was typed, and an even part of the rest for
 *  everyone else. Cents that don't divide go one each to the first few, so nothing is lost to rounding. */
export function shares({ cents, split, amounts }: Pick<Cost, "cents" | "split" | "amounts">): Map<string, number> {
  const out = new Map(split.filter((id) => id in amounts).map((id) => [id, amounts[id]]));
  const rest = split.filter((id) => !(id in amounts)).sort();
  const left = Math.max(0, cents - [...out.values()].reduce((a, b) => a + b, 0));
  rest.forEach((id, i) => out.set(id, Math.floor(left / rest.length) + (i < left % rest.length ? 1 : 0)));
  return out;
}

/** Why the typed amounts don't work for this cost, or null when they do. */
export function amountsProblem({ cents, split, amounts }: Pick<Cost, "cents" | "split" | "amounts">, currency: string): string | null {
  const typed = Object.values(amounts).reduce((a, b) => a + b, 0);
  if (typed > cents) return `The amounts add up to ${money(typed, currency)}, which is more than the ${money(cents, currency)} paid.`;
  if (split.length && split.every((id) => id in amounts) && typed !== cents) return `The amounts add up to ${money(typed, currency)}, not ${money(cents, currency)}. Fix one, or leave a box empty to split what's left.`;
  return null;
}

/** What each person has paid beyond their part (above zero) or still owes (below), in one currency. Always adds up to zero. */
export function balances(costs: Cost[], currency: Cost["currency"]): Map<string, number> {
  const out = new Map<string, number>();
  const add = (id: string, cents: number) => out.set(id, (out.get(id) ?? 0) + cents);
  for (const c of costs) {
    if (c.currency !== currency || !c.split.length) continue;
    add(c.paidBy, c.cents);
    for (const [id, owes] of shares(c)) add(id, -owes);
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
