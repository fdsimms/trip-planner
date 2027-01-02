// Keeps the app and the last copy of the trip on the phone, for the long stretches with no signal.
// The network always comes first for the trip, so what's kept is only used when there's nothing newer to be had.
const SHELL = "shell-v2";
// Signing out deletes this one (web/src/SignIn.tsx), and the page writes to it itself until this is set up (web/src/api.ts).
const DATA = "data-v1";

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const page = await fetch("/", { cache: "no-store" });
    const html = await page.clone().text();
    await cache.put("/", page);
    await cache.addAll([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]));
  })());
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const kept = (res) => {
  const headers = new Headers(res.headers);
  headers.set("X-Kept", "1");
  return new Response(res.body, { status: res.status, headers });
};
async function newest(req, name, key = req) {
  const cache = await caches.open(name);
  try {
    // On a weak signal a request can hang for a minute, so the kept copy is used after a few seconds.
    const have = await cache.match(key);
    const res = await fetch(req, have ? { signal: AbortSignal.timeout(6000) } : undefined);
    if (res.ok) await cache.put(key, res.clone());
    // Taken off the trip, or a new link: what was kept isn't theirs to read anymore.
    else if (res.status === 401) await cache.delete(key);
    else if (res.status >= 500 && have) return kept(have);
    return res;
  } catch (err) {
    const have = await cache.match(key);
    if (have) return kept(have);
    throw err;
  }
}
async function once(req, name) {
  const cache = await caches.open(name);
  const have = await cache.match(req);
  if (have) return have;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.endsWith(".ics") || url.pathname.startsWith("/oauth/") || /^\/api\/trips\/[^/]+\/as\//.test(url.pathname)) return;
  // Only the app's own page is kept as the page. A file somebody sent in opens in a tab of its own, and used to be kept in its place.
  if (e.request.mode === "navigate" && !url.pathname.startsWith("/api/")) e.respondWith(newest(e.request, SHELL, "/"));
  else if (/^\/api\/trips\/[^/]+\/(photos|tickets)\//.test(url.pathname)) e.respondWith(once(e.request, DATA));
  else if (url.pathname.startsWith("/api/")) e.respondWith(newest(e.request, DATA));
  else e.respondWith(url.pathname.startsWith("/assets/") ? once(e.request, SHELL) : newest(e.request, SHELL));
});

// A notification from the server (server/src/push.ts). Safari takes them away from a site that gets one and shows nothing, so something always shows.
self.addEventListener("push", (e) => {
  let note = {};
  try { note = e.data.json(); } catch { /* It wasn't ours to read. */ }
  const { title = "Something changed on your trip", body = "", url = "/", tag } = note;
  e.waitUntil(self.registration.showNotification(title, { body, icon: "/icon-180.png", data: { url }, ...(tag ? { tag, renotify: true } : {}) }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const { url } = e.notification.data ?? {}, to = new URL(url ?? "/", location.origin);
  // Only ever a page of this site.
  if (to.origin !== location.origin) return;
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window" });
    if (!open) return self.clients.openWindow(to.href);
    await open.focus().catch(() => {});
    // One this worker isn't in charge of yet can't be sent anywhere.
    return open.navigate(to.href).catch(() => self.clients.openWindow(to.href));
  })());
});
