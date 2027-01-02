import { looking, lookingPath, ONLY_LOOKING } from "./looking.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
// These open a trip and save nothing, so without a signal there's nothing to say was lost.
const OPENS = /^\/(enter|group|join|sign-in)\b/;
/** When the last answer is from, if it's one kept on this device because the server couldn't be reached: null when that isn't known. */
export let kept: { at: Date | null } | false = false;

/** The first time someone opens the app, what keeps a copy of the trip (web/public/sw.js) is still being set up and doesn't see the page's requests, so the page
 *  keeps its own answers. Without this, somebody who only looked for a moment had nothing once they'd lost their signal. */
function keep(path: string, res: Response) {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !("caches" in window) || navigator.serviceWorker.controller) return;
  const copy = res.clone();
  void caches.open("data-v1").then(async (c) => { if (res.ok) await c.put(path, copy); else if (res.status === 401) await c.delete(path); }).catch(() => {});
}

export async function api<T>(method: string, path: string, body?: unknown, wait?: number): Promise<T> {
  // A picture goes by itself, and a file with what it's for goes as a form. Neither is JSON.
  const asIs = body instanceof Blob || body instanceof FormData;
  const at = looking(), to = at ? lookingPath(method, path, at) : path;
  if (to === null) throw new ApiError(400, ONLY_LOOKING);
  let res: Response;
  try {
    res = await fetch(`/api${to}`, { method, signal: wait ? AbortSignal.timeout(wait) : undefined, headers: { "X-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone ?? "", ...(body === undefined || asIs ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : asIs ? body : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, method === "GET" || OPENS.test(path) ? "Couldn't connect. Check your internet and try again." : "You're offline, so that wasn't saved. Try again when you have a signal.");
  }
  // Somebody else's view isn't one to have with no signal.
  if (method === "GET" && !at) keep(`/api${path}`, res);
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  // An answer that isn't the trip's own comes from in front of it (a restart, a hotel's sign-in page), so nothing got through.
  if (!res.ok || !json) throw new ApiError(json?.error ? res.status : 0, json?.error ?? "Couldn't reach the trip. Try again in a minute.");
  // The server says when it answered, and that's kept along with the rest.
  if (method === "GET") kept = res.headers.get("X-Kept") === "1" && { at: res.headers.has("Date") ? new Date(res.headers.get("Date")!) : null };
  return json;
}

/** A photo made small enough to send, as a JPEG. Drawing it again also drops the place and time stored inside it. */
export async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(new Error("empty"))), "image/jpeg", 0.82));
  } catch {
    throw new ApiError(0, `Couldn't open ${file.name}. Try a JPEG or PNG, or a screenshot of it.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
