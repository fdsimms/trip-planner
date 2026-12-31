import { HttpError } from "./errors.ts";
import { isNumber, MOST_NUMBER } from "../../shared/calling.ts";
import { addDays, dayKey, isDay } from "../../shared/dates.ts";

// Checks what a browser sends. Each refuses with words the person can act on, or gives back a clean value.
export type Body = Record<string, unknown>;
const bad = (message: string) => new HttpError(400, message);

export function text(v: unknown, what: string, max: number, needed = false): string {
  if (v == null) v = "";
  if (typeof v !== "string") throw bad(`${what} has to be words.`);
  const s = v.trim();
  if (needed && !s) throw bad(`${what} is empty. Type something first.`);
  if (s.length > max) throw bad(`${what} is too long. Keep it under ${max} letters.`);
  return s;
}
export function whole(v: unknown, what: string, max: number): number | null {
  if (v == null || v === "") return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > max) throw bad(`${what} has to be a whole number, up to ${max}.`);
  return v;
}
export function oneOf<T extends string>(v: unknown, all: readonly T[], what: string): T {
  if (!all.includes(v as T)) throw bad(`${what} isn't one of the choices.`);
  return v as T;
}
export function day(v: unknown, what: string): string | null {
  if (v == null || v === "") return null;
  if (!isDay(v)) throw bad(`${what} isn't a date.`);
  return v;
}
/** Refuses a day that's over. A day's grace, since the server's clock isn't the person's. `at` is the moment now. */
export function notPast(d: string | null, at: string, what: string): string | null {
  if (d && d < addDays(dayKey(new Date(at)), -1)) throw bad(`${what} has already passed.`);
  return d;
}
export function clock(v: unknown, what: string): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw bad(`${what} isn't a time. Write it like 18:00.`);
  return v;
}
/** A web address, or nothing. Only http and https: anything else could run as code when it's tapped. */
export function link(v: unknown): string {
  const s = text(v, "The link", 1000);
  if (!s) return "";
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    if ((u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".")) return u.href;
  } catch {
    // Said below.
  }
  throw bad("That isn't a web link. It should start with https://");
}
/** A phone number that can be called, or nothing. */
export function number(v: unknown): string {
  const s = text(v, "The phone number", MOST_NUMBER);
  if (s && !isNumber(s)) throw bad("The phone number can only have numbers in it, such as 902-555-0142.");
  return s;
}
export const yes = (v: unknown) => v === true;
