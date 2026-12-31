export interface Spot { lat: number; lng: number }
/** A place that was suggested while someone typed (server/src/places.ts). */
export interface Found extends Spot {
  /** Its name, or the first line of an address. */
  name: string;
  /** It's a place with a name of its own, and not only an address. */
  named: boolean;
  /** The rest of the address, under the name. */
  address: string;
  /** All of it in one line, which is what's filled in. */
  whole: string;
  town: string;
  /** What to ask for its phone number with. Only a place with a name of its own has one. */
  id?: string;
  /** The country's two letters, "PT". */
  country?: string;
}
/** The address of a place somebody picked, for a field with only the address in it. */
export const addressOnly = (f: Found): string => (f.named && f.address ? f.address : f.whole);
/** Too few letters to look for anything. */
export const LEAST_LETTERS = 3;
/** Whether what's typed is worth looking for: words, and not a link that was pasted or a spot on the map. */
export const canLookFor = (typed: string): boolean => { const t = typed.trim(); return t.length >= LEAST_LETTERS && !/https?:\/\//i.test(t) && /\p{L}{2}/u.test(t); };
