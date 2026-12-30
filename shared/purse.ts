// People who share their money, such as a couple: it doesn't matter which of them paid or owes, so they settle with everyone else as one.

/** Whose name stands for each person who shares money. Someone on their own isn't in it. */
export type Purses = Record<string, string>;

/** `viewer` stands for their own, so what they owe is theirs to pay and mark, and whoever comes first stands for each of the others. */
export function pursesOf(people: { id: string; purse?: string | null }[], viewer: string): Purses {
  const out: Purses = {};
  for (const p of people) {
    if (!p.purse) continue;
    const all = people.filter((x) => x.purse === p.purse).map((x) => x.id);
    if (all.length > 1) out[p.id] = all.includes(viewer) ? viewer : all[0];
  }
  return out;
}
/** Everyone who shares money with this person, them first. */
export const sharing = (purses: Purses, id: string): string[] => [id, ...Object.keys(purses).filter((x) => x !== id && purses[x] === purses[id] && purses[id] !== undefined)];
