// The iPhone app (phone/) is this site with what a page can't do by itself in an app: links open in it, files open over it with a way back, and it prints.
import { api } from "./api.ts";

/** The iPhone app, when this is open in it. */
const app = (window as { ReactNativeWebView?: { postMessage(text: string): void } }).ReactNativeWebView;
export const inApp = !!app;
const ask = (what: object) => app!.postMessage(JSON.stringify(what));

/** Opens the phone's print panel, or the browser's. */
export const print = () => (app ? ask({ print: document.title }) : window.print());

/** Whether this version of the app can have notifications. Ones from before can't. */
export const appNotifies = inApp && !!(window as { wandermentNotifies?: boolean }).wandermentNotifies;
/** Whether this version of the app is in the iPhone's share sheet. */
export const appShares = inApp && !!(window as { wandermentShares?: boolean }).wandermentShares;
let shares: string | null | undefined;
/** Gives the share sheet's card what it sends things in with, or takes it away once nobody is on a trip here (server/src/sharing.ts). */
async function letShare() {
  if (!appShares) return;
  try {
    const { key } = await api<{ key: string | null }>("PUT", "/share-key");
    if (key !== shares) ask({ share: key ?? "" });
    shares = key;
  } catch { /* Without a signal it keeps what it had. */ }
}
/** Where Apple takes this phone's notifications, or why there isn't one: they said no (`blocked`), they haven't been asked, or it didn't work. */
export interface AppleSaid { token?: string; why?: "blocked" | "unasked" | "failed" }
let answered: Promise<unknown> = Promise.resolve();
/** `asking` shows iOS's own question when it hasn't been answered. One at a time, because an answer doesn't say which of them it's for. */
export const askApple = (asking: boolean): Promise<AppleSaid> => {
  const said = answered.then(() => new Promise<AppleSaid>((yes) => {
    addEventListener("wanderment-notify", (e) => yes((e as CustomEvent<AppleSaid>).detail), { once: true });
    ask({ notify: asking ? "ask" : "read" });
  }));
  answered = said;
  return said;
};

const base64 = (file: Blob) => new Promise<string>((yes, no) => {
  const r = new FileReader();
  r.onload = () => yes(String(r.result).split(",")[1] ?? "");
  r.onerror = () => no(r.error);
  r.readAsDataURL(file);
});
/** What the server calls it. The end of the name is how iOS knows what it is. */
const nameOf = (res: Response) => {
  const said = res.headers.get("Content-Disposition") ?? "", [, coded] = /filename\*=UTF-8''([^;]+)/.exec(said) ?? [], [, plain] = /filename="([^"]+)"/.exec(said) ?? [];
  return coded ? decodeURIComponent(coded) : plain ?? "File";
};
/** A file of the trip's: a ticket, or something sent in. It's read here, because only this page is signed in, and a ticket kept for
 *  when there's no signal is here too. */
async function show(link: HTMLAnchorElement) {
  if (link.getAttribute("aria-busy") === "true") return;
  link.setAttribute("aria-busy", "true");
  link.classList.add("busy");
  try {
    const res = await fetch(link.href);
    if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Try again in a minute.");
    ask({ file: { name: nameOf(res), data: await base64(await res.blob()) } });
  } catch (e) {
    ask({ trouble: { title: "Couldn't open that file", why: e instanceof TypeError ? "Check your internet and try again." : (e as Error).message } });
  } finally {
    link.removeAttribute("aria-busy");
    link.classList.remove("busy");
  }
}

const LAST = "last-trip";
/** The trip that's open, or null once it can't be opened anymore. The app starts on it, because iOS often closes an app that isn't being looked at. */
export function lastTrip(id: string | null) {
  if (!app) return;
  if (!id || !shares) void letShare();
  try { if (id) localStorage.setItem(LAST, id); else localStorage.removeItem(LAST); } catch { /* Then it starts on the list of trips. */ }
}

let goes: ((path: string) => void) | null = null, late: string | null = null;
/** Runs once, before anything is drawn. */
export function startInApp() {
  if (!app) return;
  document.documentElement.classList.add("in-app");
  let last: string | null = null;
  try { last = localStorage.getItem(LAST); } catch { /* It starts on the list of trips. */ }
  if (last && !location.hash.replace(/^#\/?/, "")) location.replace(`#/t/${last}`);
  // A link can come before anything here is drawn, and it's kept until something can go there.
  addEventListener("wanderment-open", (e) => { const to = String((e as CustomEvent).detail); if (goes) goes(to); else late = to; });
  ask({ up: true });
  void letShare();
  document.addEventListener("click", (e) => {
    const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="/api/"]');
    if (!link) return;
    e.preventDefault();
    void show(link);
  }, true);
}
/** A link somebody tapped somewhere else, such as in a message, while the app was running. */
export function onOpened(go: (path: string) => void) {
  goes = go;
  const to = late;
  late = null;
  if (to !== null) go(to);
  return () => { goes = null; };
}
