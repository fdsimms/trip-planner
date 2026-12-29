import { Platform } from "react-native";

/**
 * Talking to the server. In a browser the server answers on the page's own address. The iPhone app takes it from
 * EXPO_PUBLIC_API_URL (eas.json), or finds `npm run dev:api` on this computer. Who you are is the server's cookie,
 * which iOS and browsers both keep.
 */
const SERVER = Platform.OS === "web" ? "" : (process.env.EXPO_PUBLIC_API_URL || "http://localhost:8787").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SERVER}/api${path}`, { method, credentials: "include", headers: body === undefined ? {} : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, method === "GET" ? "Couldn't connect. Check your internet and try again." : "You're offline, so that wasn't saved. Try again when you have a signal.");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new ApiError(json?.error ? res.status : 0, json?.error ?? "Couldn't reach the trip. Try again in a minute.");
  return json;
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again in a minute.");
