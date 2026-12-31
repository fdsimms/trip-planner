import type { TripView } from "../../shared/types.ts";
import { usesApp } from "../../shared/asked.ts";
import { api, ApiError } from "./api.ts";
import { appNotifies, askApple, inApp } from "./phone.ts";

// Notifications on this phone or computer. In a browser they need the service worker (public/sw.js), so only the built app has them, and on an iPhone only once
// the site is on the Home Screen. The iPhone app has its own, which go through Apple.

/** What can be done about them here. `home` is an iPhone's browser, where the Home Screen comes first. */
export type PushState = "on" | "off" | "home" | "blocked" | "update" | "notInApp" | "oldPhone" | "cant" | "none";

const browserCan = () => import.meta.env.PROD && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** An iPad's browser says that it's a Mac. */
export const isApple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const onHomeScreen = () => (navigator as { standalone?: boolean }).standalone === true;
/** "none" is that nothing about them should show at all. */
export function pushState(trip: TripView): PushState {
  const { push } = trip, me = trip.people.find((p) => p.id === trip.me);
  if (!push || !me || !usesApp(me)) return "none";
  if (inApp) return !push.app ? "notInApp" : !appNotifies ? "update" : push.on ? "on" : "off";
  if (!browserCan()) return !isApple ? "cant" : onHomeScreen() ? "oldPhone" : "home";
  return Notification.permission === "denied" ? "blocked" : push.on && Notification.permission === "granted" ? "on" : "off";
}
export const thisOne = () => (matchMedia("(pointer: coarse)").matches ? "phone" : "computer");

/** Where this one's notifications were last said to go, so the server is only told again when that has changed. */
const TOLD = "push-address";
const told = () => { try { return localStorage.getItem(TOLD); } catch { return null; } };
const remember = (address: string) => { try { localStorage.setItem(TOLD, address); } catch { /* It's told again the next time. */ } };
async function tell(trip: string, address: string, body: object): Promise<TripView> {
  const t = await api<TripView>("PUT", `/trips/${trip}/push`, { ...body, zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  remember(address);
  return t;
}

const keyBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
async function subscription(key: string): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready;
  return (await pushManager.getSubscription()) ?? pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
}
const FAILED = "Couldn't turn on notifications. Check your internet and try again.";

/** Asks, in the phone's or browser's own words, and turns them on. Answers with the trip, "blocked" when they said no now or before, or null when they closed the question. */
export async function turnOnPush(trip: TripView): Promise<TripView | "blocked" | null> {
  if (inApp) {
    const said = await askApple(true);
    if (said.why === "failed") throw new ApiError(0, FAILED);
    return said.token ? tell(trip.id, said.token, { iphone: said.token }) : "blocked";
  }
  const said = await Notification.requestPermission();
  if (said !== "granted") return said === "denied" ? "blocked" : null;
  const sub = await subscription(trip.push!.key).catch((e) => { console.error(e); throw new ApiError(0, FAILED); });
  return tell(trip.id, sub.endpoint, sub.toJSON());
}
/** While they're on: a browser or Apple can give this one another address, and then nothing would arrive at the old one. */
export async function bringPush(trip: TripView) {
  if (pushState(trip) !== "on") return;
  if (inApp) {
    const { token } = await askApple(false);
    if (token && token !== told()) await tell(trip.id, token, { iphone: token });
    return;
  }
  const sub = await subscription(trip.push!.key);
  if (sub.endpoint !== told()) await tell(trip.id, sub.endpoint, sub.toJSON());
}
/** What the browser itself keeps, once the server has stopped sending. */
export async function forgetPush() {
  try { localStorage.removeItem(TOLD); } catch { /* Nothing was kept. */ }
  if (!inApp && browserCan() && Notification.permission === "granted") await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe();
}
