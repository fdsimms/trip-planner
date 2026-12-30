import { useCallback, useEffect, useState } from "react";
import type { ApiError } from "./api.ts";

// Which trip each link opened on this device, so it opens the copy kept here when there's no signal. A link is somebody's key to a trip, so only a
// fingerprint of it is kept, and signing out forgets them all.
const KEY = "links";
const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>; } catch { return {}; } };
const mark = async (token: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))));

export const tripOf = async (token: string): Promise<string | undefined> => { try { return read()[await mark(token)]; } catch { return undefined; } };
export const keepLink = async (token: string, trip: string) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [await mark(token)]: trip })); } catch { /* It still opens with a signal. */ } };
export const forgetLinks = () => { try { localStorage.removeItem(KEY); } catch { /* Nothing was kept. */ } };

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
