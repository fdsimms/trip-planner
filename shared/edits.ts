// A form can be open for a while, and somebody else can change the same thing meanwhile. So saving one says only what was
// changed on it, and a list somebody else has added to keeps what they added.

/** Whatever order an object's fields are in. */
const inOrder = (_: string, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a, inOrder) === JSON.stringify(b, inOrder);

/**
 * What's different from when the form was opened. Fields that mean nothing apart, such as a price and its currency, go in
 * `together`: when one of them changed, all of them are sent.
 */
export function changed<T extends object>(was: Partial<T>, now: T, together: readonly (readonly (keyof T)[])[] = []): Partial<T> {
  const keys = (Object.keys(now) as (keyof T)[]).filter((k) => !same(was[k], now[k]));
  const send = new Set(keys.flatMap((k) => [k, ...together.filter((g) => g.includes(k)).flat()]));
  return Object.fromEntries(Object.entries(now).filter(([k]) => send.has(k as keyof T))) as Partial<T>;
}

/** A list as one person left it, without what somebody else has taken off since it was opened, and with what they added. */
export function mergeList<T>(was: T[], sent: T[], now: T[]): T[] {
  const has = (list: T[], one: T) => list.some((x) => same(x, one));
  return [...sent.filter((x) => !has(was, x) || has(now, x)), ...now.filter((x) => !has(was, x) && !has(sent, x))];
}

interface Sleeps { id: string; people: string[] }
/** The same for rooms, which have ids: two people can change two rooms, or two things about one. A new one has no id yet. */
export function mergeRooms<R extends Sleeps>(was: R[], sent: R[], now: R[]): R[] {
  const find = (list: R[], id: string) => (id ? list.find((r) => r.id === id) : undefined);
  const roomOf = (list: R[], person: string) => list.find((r) => r.people.includes(person));
  // Whoever this person moved goes where they put them. Everyone else stays where they are now.
  const moved = (person: string) => roomOf(was, person)?.id !== roomOf(sent, person)?.id;
  // Someone only taken out of a room comes out of that one, not out of another they've been put in since.
  const stays = (person: string, room: R) => !moved(person) || (!roomOf(sent, person) && roomOf(was, person)?.id !== room.id);
  const kept = now.filter((n) => !find(was, n.id) || find(sent, n.id)).map((n) => {
    const w = find(was, n.id), s = find(sent, n.id);
    return { ...n, ...(w && s ? changed<R>(w, s) : {}), people: [...n.people.filter((p) => stays(p, n)), ...(s?.people ?? []).filter(moved)] };
  });
  // One that somebody else took off comes back only if this person was changing it, so what they typed isn't lost.
  const added = sent.filter((s) => {
    const w = find(was, s.id);
    return !find(now, s.id) && (!w || s.people.some(moved) || Object.keys(changed<R>(w, s)).some((k) => k !== "people"));
  }).map((s) => ({ ...s, people: s.people.filter((p) => moved(p) || !roomOf(now, p)) }));
  return [...kept, ...added];
}
