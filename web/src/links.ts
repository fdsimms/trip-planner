import { useCallback, useEffect, useState } from "react";
import type { ApiError } from "./api.ts";
import { sayNext } from "./Toasts.tsx";

// Which trip each link opened on this device, so it opens the copy kept here when there's no signal. A link is somebody's key to a trip, so only a
// fingerprint of it is kept, and signing out forgets them all.
const KEY = "links";
const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>; } catch { return {}; } };
const mark = async (token: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))));

const tripOf = async (token: string): Promise<string | undefined> => { try { return read()[await mark(token)]; } catch { return undefined; } };
const keepLink = async (token: string, trip: string) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [await mark(token)]: trip })); } catch { /* It still opens with a signal. */ } };
export const forgetLinks = () => { try { localStorage.removeItem(KEY); } catch { /* Nothing was kept. */ } };

/** What opening a link answers with. `still` is for a planner, who stays themselves whoever's link it is ("" for the group's). */
export interface Opened { id: string; still?: { link: string; you: string } }
export async function openTrip(token: string, { id, still }: Opened) {
  await keepLink(token, id);
  if (still) sayNext(`This is ${still.link ? `${still.link}'s` : "the group's"} link. You're still ${still.you} here.`);
  location.replace(`#/t/${id}`);
}

/** Asks about a link, and opens the copy of its trip kept on this device when there's no signal, or only a weak one. */
export async function orKept(token: string, ask: (wait?: number) => Promise<unknown>) {
  const before = await tripOf(token);
  try { await ask(before ? 6000 : undefined); } catch (e) {
    if ((e as ApiError).status !== 0 || !before) throw e;
    location.replace(`#/t/${before}`);
  }
}

export interface Opening { error: string; /** It's only the connection, so trying again can help. */ lost: boolean; again: () => Promise<void> }
/** Does something as soon as the page opens. When there's no signal, it tries again by itself once there is, or when asked. */
export function useOpening(run: () => Promise<unknown>, on: string): Opening {
  const [failed, setFailed] = useState<ApiError | null>(null);
  const again = useCallback(async () => { try { await run(); setFailed(null); } catch (e) { setFailed(e as ApiError); } }, [on]);
  useEffect(() => { void again(); }, [again]);
  useEffect(() => {
    if (failed?.status !== 0) return;
    const back = () => void again();
    addEventListener("online", back);
    return () => removeEventListener("online", back);
  }, [failed, again]);
  return { error: failed?.message ?? "", lost: failed?.status === 0, again };
}
