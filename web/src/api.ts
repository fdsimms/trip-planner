export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
// These open a trip and save nothing, so without a signal there's nothing to say was lost.
const OPENS = /^\/(enter|group|join|sign-in)\b/;
/** Whether the last answer was one kept on this device, because the server couldn't be reached. */
export let fromKept = false;

export async function api<T>(method: string, path: string, body?: unknown, wait?: number): Promise<T> {
  const picture = body instanceof Blob;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, signal: wait ? AbortSignal.timeout(wait) : undefined, headers: body === undefined || picture ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : picture ? body : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, method === "GET" || OPENS.test(path) ? "Couldn't connect. Check your internet and try again." : "You're offline, so that wasn't saved. Try again when you have a signal.");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  // An answer that isn't the trip's own comes from in front of it (a restart, a hotel's sign-in page), so nothing got through.
  if (!res.ok || !json) throw new ApiError(json?.error ? res.status : 0, json?.error ?? "Couldn't reach the trip. Try again in a minute.");
  if (method === "GET") fromKept = res.headers.get("X-Kept") === "1";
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
