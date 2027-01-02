import { alreadyPaid, leftOfPlanned } from "./costs.ts";
import { pursesOf } from "./purse.ts";
import { travelNow } from "./travel.ts";
import type { Cost, How, Job, PackItem, Planned, Souvenir, Travel, TripView, Way } from "./types.ts";

/** A change made with no signal. It shows at once on this device, and is sent when there's a connection. */
export interface Held { method: string; path: string; body: Record<string, unknown> }

/**
 * Only what can't be wrong by the time it arrives: a list, a job that's done, a cost, saying "I'm in", how you're getting there. Answers about a house
 * need its latest pictures. A seat in a car can be taken first, and then they're told it's full (the owner's choice, 29 December 2026).
 */
export const canHold = (method: string, path: string): boolean => /^(POST \/jobs|PUT \/jobs\/[\w-]+\/done|POST \/packing|PATCH \/packing\/[\w-]+|POST \/souvenirs|PATCH \/souvenirs\/[\w-]+|POST \/costs|PUT \/items\/[\w-]+\/coming|PUT \/travel\/[\w-]+|PUT \/cars\/[\w-]+\/riding)$/.test(`${method} ${path}`);

/** The trip as it will be once these are sent. */
export function withHeld(trip: TripView, held: Held[]): TripView {
  return held.reduce((t, { method, path, body }) => {
    const [, what, id] = path.split("/");
    if (what === "packing" && method === "POST") {
      if (t.packing.some((p) => p.id === body.id)) return t;
      const one: PackItem = { id: body.id as string, title: (body.title as string).trim(), mine: !!body.mine, buy: !!body.buy, everyone: !!body.everyone && !body.mine && !body.buy, broughtBy: null, leftBy: null, packed: false };
      return { ...t, packing: [...t.packing, one] };
    }
    if (what === "packing") return { ...t, packing: t.packing.map((p) => (p.id !== id ? p : "everyone" in body ? (!!body.everyone === !!p.everyone ? p : { ...p, everyone: !!body.everyone, broughtBy: null, leftBy: null, packed: false }) : "bring" in body ? { ...p, broughtBy: body.bring ? ((body.person as string | undefined) ?? t.me) : null, leftBy: body.bring ? null : p.leftBy, packed: false } : { ...p, packed: !!body.packed })) };
    if (what === "jobs") {
      if (method === "PUT") return { ...t, jobs: (t.jobs ?? []).map((j) => (j.id === id ? { ...j, done: !!body.done } : j)) };
      if (t.jobs?.some((j) => j.id === body.id)) return t;
      // Added with only what it is. Who does it and when is said once it's there.
      const one: Job = { id: body.id as string, title: (body.title as string).trim(), day: null, at: null, note: "", who: null, done: false, addedBy: t.me, given: null, leftBy: null, ...(t.people.some((p) => p.id === t.me && p.planner) ? { seen: true, cant: null } : {}) };
      return { ...t, jobs: [...(t.jobs ?? []), one] };
    }
    if (what === "souvenirs") {
      const words = (v: unknown) => ((v as string | undefined) ?? "").trim();
      const typed = { who: words(body.who), what: words(body.what), stopId: (body.stopId as string) || null, cents: (body.cents as number | null | undefined) ?? null };
      const currency = typed.cents == null ? null : (body.currency as Souvenir["currency"]);
      if (method === "POST") {
        if (t.souvenirs.some((x) => x.id === body.id)) return t;
        return { ...t, souvenirs: [...t.souvenirs, { id: body.id as string, mine: !body.shared, ...typed, currency, got: false, getBy: null, leftBy: null }] };
      }
      return { ...t, souvenirs: t.souvenirs.map((x) => {
        if (x.id !== id) return x;
        const sent = (Object.keys(typed) as (keyof typeof typed)[]).filter((k) => k in body);
        const next: Souvenir = { ...x, ...Object.fromEntries(sent.map((k) => [k, typed[k]])) };
        if ("cents" in body) next.currency = currency;
        if ("get" in body) {
          const getBy = body.get ? t.me : null;
          if (getBy !== x.getBy) Object.assign(next, { getBy, got: false, leftBy: getBy ? null : x.leftBy });
        }
        if ("got" in body) next.got = !!body.got;
        return next;
      }) };
    }
    if (what === "costs") {
      if (t.costs.some((c) => c.id === body.id)) return t;
      const { planned, moreToPay, ...cost } = body;
      if (body.payback && alreadyPaid(t.costs, cost as unknown as Cost, pursesOf(t.people, t.me))) return t;
      // What was planned and is now paid comes off that list, or what's left of it stays there.
      const left = (p: Planned) => { const cents = moreToPay ? leftOfPlanned(p, t.people, cost.cents as number) : 0; return cents ? [{ ...p, cents, each: false }] : []; };
      return { ...t, costs: [...t.costs, { payback: false, amounts: {}, addedBy: t.me, stayId: null, petFee: false, ...cost } as unknown as Cost], ...(planned ? { planned: (t.planned ?? []).flatMap((p) => (p.id === planned ? left(p) : [p])) } : {}) };
    }
    if (what === "travel") {
      const way = body.way as Way, rest = (t.travel ?? []).filter((x) => x.personId !== id || x.way !== way);
      if (body.how == null) return { ...t, travel: rest };
      const said = travelNow(body, t.travel?.find((x) => x.personId === id && x.way === way));
      const one: Travel = { personId: id, way, how: said.how as How, at: (said.at as string) || null, note: ((said.note as string | undefined) ?? "").trim() };
      // In the server's order: by person, the way there first.
      const place = (x: Travel) => t.people.findIndex((p) => p.id === x.personId) * 2 + (x.way === "there" ? 0 : 1);
      const day = body.day as string | undefined, key = way === "there" ? "arrives" : "leaves";
      const whole = way === "there" ? t.startsOn : t.endsOn;
      return { ...t, travel: [...rest, one].sort((a, b) => place(a) - place(b)), people: day === undefined ? t.people : t.people.map((p) => (p.id === id ? { ...p, [key]: day === whole ? null : day } : p)) };
    }
    if (what === "cars") {
      const who = (body.person as string | undefined) ?? t.me;
      return { ...t, cars: (t.cars ?? []).map((c) => (c.id !== id ? c : { ...c, riders: !body.riding ? c.riders.filter((r) => r !== who) : c.riders.includes(who) ? c.riders : [...c.riders, who] })) };
    }
    return { ...t, items: t.items.map((i) => {
      if (i.id !== id) return i;
      const who = (body.person as string | undefined) ?? t.me;
      const [yes, no] = [i.in.filter((p) => p !== who), i.out.filter((p) => p !== who)];
      return { ...i, in: body.coming === true ? [...yes, who] : yes, out: body.coming === false ? [...no, who] : no };
    }) };
  }, trip);
}
